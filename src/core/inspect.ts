import { newDependencies } from './dependencies.ts';
import { changedLines, type ChangedLine } from './diff.ts';

type Rule = readonly [RegExp, string];

const TEST_FILE = /(^|\/)(tests?|__tests__|specs?|e2e)\/|[._](test|spec)\.\w+$|(^|\/)test_\w+\.py$|(^|[./])Tests?\//;
const where = ({ file, line }: ChangedLine): string => `${file}:${line}`;

/** Claves con un formato conocido. Es una red mínima: un proyecto puede sumar gitleaks como control. */
const SECRETS: readonly Rule[] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'clave privada'],
  [/\b(AKIA|ASIA)[A-Z0-9]{16}\b/, 'clave de AWS'],
  [/\bgh[pousr]_\w{30,}|\bgithub_pat_\w{40,}/, 'clave de GitHub'],
  [/\b[sr]k_live_\w{16,}/, 'clave de pagos'],
  [/\bsk-(ant|proj)-[\w-]{20,}/, 'clave de un servicio de IA'],
  [/\bsb_secret_\w{16,}/, 'clave secreta de Supabase'],
  [/\bAIza[\w-]{35}\b/, 'clave de Google'],
  [/\bxox[abprs]-[\w-]{12,}/, 'clave de Slack'],
  [/\b(postgres(ql)?|mysql|mongodb(\+srv)?|rediss?):\/\/[^\s:/@]+:(?!\$|<|\[|postgres@|password@)[^\s@]{4,}@(?!localhost|127\.0\.0\.1)/, 'contraseña de una base de datos'],
];

/** Una clave de Supabase es pública o de administrador según su contenido. */
const isAdminToken = (text: string): boolean =>
  [...text.matchAll(/\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)].some(([, body = '']) => Buffer.from(body, 'base64url').toString().includes('service_role'));

/** Dónde hay claves en lo nuevo. Nunca devuelve su valor. */
export const secretsIn = (diff: string): string[] =>
  changedLines(diff).filter(({ added }) => added).flatMap((line) => {
    const kind = isAdminToken(line.text) ? 'clave de administrador de Supabase' : SECRETS.find(([pattern]) => pattern.test(line.text))?.[1];
    return kind === undefined ? [] : [`${where(line)} (${kind})`];
  });

const WEAK: readonly Rule[] = [
  [/\b(test|it|describe|suite)\.(only|skip|todo|fixme)\b|\bx(it|describe|test)\(|\bf(it|describe)\(|pytest\.(mark\.)?skip|@(Disabled|Ignore)\b|\bt\.Skip(f|Now)?\(|#\[ignore\b|markTest(Skipped|Incomplete)\(|\[Ignore\b|\bSkip\s*=\s*"|\bskip:\s*(true|['"])|^\s*(skip|pending)\b(?!\s*[=:(])/, 'salta pruebas o deja solo una'],
  [/waitForTimeout\(|setTimeout\(\s*(resolve|r|res|done)\b|\b(\w+\.)?[sS]leep\(|^\s*sleep \d|\bTask\.Delay\(|\bFuture\.delayed\(/, 'espera un tiempo fijo en lugar de un resultado'],
  [/\bMath\.random\(|\brandom\.(random|randint|choice)\(|\brand\.(Int|Float)\w*\(|\brand::random\b|\bnew Random\(\)|\bmt_rand\(/, 'usa azar sin una semilla fija'],
  [/\bexpect\((true|false|\d+)\)|\bassert(\.ok)?\(true\)|\bassert\.\w*[eE]qual\((\d+|true|false), \3\)|\bassert True\b|\bassert!\(true\)|\b[aA]ssert(\.|That\()?[tT]rue\(true\)|\bexpect\(true, (true|isTrue)\)/, 'comprueba algo que siempre es cierto'],
];

/** Pruebas que dan verde sin comprobar nada, o que a veces fallan solas. */
export const weakTests = (diff: string): string[] =>
  changedLines(diff).filter(({ added, file }) => added && TEST_FILE.test(file)).flatMap((line) => {
    const problem = WEAK.find(([pattern]) => pattern.test(line.text))?.[1];
    return problem === undefined ? [] : [`${where(line)} ${problem}`];
  });

/** Lo que más se equivocan los agentes de código es quién puede hacer qué, y ningún analizador lo ve: se manda a una sesión de ataque. */
const SENSITIVE: readonly Rule[] = [
  [/\b(app|router|fastify|server)\.(get|post|put|patch|delete)\(|export (async )?function (GET|POST|PUT|PATCH|DELETE)\b|@(Get|Post|Put|Patch|Delete)(Mapping)?\(|['"]use server['"]|(?<!method:\s*)['"`](POST|PUT|PATCH|DELETE)(\s+\/[^'"`]*)?['"`]|\/\^?(POST|PUT|PATCH|DELETE)\b.*\\\/|@\w+\.route\(|\bHandleFunc\(/, 'abre una entrada al servidor'],
  [/(create|alter|drop) policy|row level security|security definer|service_role|\bgrant \w+/i, 'cambia permisos de la base de datos'],
  [/\b(jwt|jsonwebtoken|bcrypt|argon2|set-cookie|signIn\w*|signUp\w*|resetPassword\w*)\b/i, 'cambia sesiones o contraseñas'],
  [/dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|v-html|\{@html/, 'muestra HTML sin limpiar'],
  [/\beval\(|new Function\(|child_process|(?<![.\w])exec(File)?(Sync)?\(|os\.system|subprocess\./, 'ejecuta código o comandos'],
  [/\b(select\b.+\bfrom|insert into|update\s+\w+\s+set|delete from)\b.*(\$\{|['"`]\s*\+)/i, 'arma una consulta pegando texto'],
  [/rejectUnauthorized:\s*false|verify\s*=\s*False|allow-origin['"]?\s*[,:]\s*['"]\*|origin:\s*['"]\*/i, 'quita una protección de red'],
  [/type=['"]file['"]|\bmulter\b|\bformidable\b/, 'recibe archivos'],
];

/** Partes del cambio que merecen un intento de ataque, aunque el ticket sea de riesgo bajo. */
export const sensitive = (diff: string): string[] =>
  changedLines(diff).filter(({ added, file }) => added && !TEST_FILE.test(file) && !/\.(md|txt|lock|json)$/.test(file)).flatMap((line) => {
    const reason = SENSITIVE.find(([pattern]) => pattern.test(line.text))?.[1];
    return reason === undefined ? [] : [`${where(line)} ${reason}`];
  });

/** De qué trata el ticket. El código puede no delatarse, y un cobro sin revisar cuesta más que una revisión de sobra. */
const TOPICS: readonly Rule[] = [
  [/(?<!\p{L})(cobr(o|os|a|ar|as|ó|e|ado|ados)|pag(o|os|a|ar|as|ó|ue|ado|ados)|reembols\p{L}*|devoluci(ón|ones) de(l)? dinero|factur\p{L}*|transfer\p{L}*|saldos?|recarg\p{L}*|charg(e|es|ed|ing)|pay|payments?|paid|refund\p{L}*|checkout|invoic\p{L}*|billing)(?!\p{L})/iu, 'mueve dinero'],
  [/(?<!\p{L})(contraseñas?|passwords?|iniciar sesión|inicio de sesión|log ?in|sign ?(in|up)|permisos?|permissions?|roles?|administrador(a|es)?|admins?)(?!\p{L})/iu, 'decide quién puede entrar o hacer algo'],
  [/(?<!\p{L})(cédulas?|pasaportes?|historias? clínicas?|datos personales|tarjetas? de (crédito|débito)|personal data|passports?|medical records?|credit cards?)(?!\p{L})/iu, 'guarda o muestra datos personales delicados'],
];
interface Described { readonly title: string; readonly criteria: readonly { readonly when: string; readonly then: string }[] }

export function delicateTopics({ title, criteria }: Described): string[] {
  const text = [title, ...criteria.flatMap(({ when, then }) => [when, then])].join('\n');
  return TOPICS.filter(([pattern]) => pattern.test(text)).map(([, reason]) => `el ticket ${reason}`);
}

/** Volver a la versión anterior no recupera un dato borrado. */
const DESTRUCTIVE = /\b(drop\s+(table|column|schema)|truncate\s+(table\s+)?\w+|alter\s+column\s+\S+\s+(set\s+data\s+)?type|rename\s+(column|to)\b)|\.(dropTable|dropColumn|dropCollection)\(/i;

const TEST_CASE = /^\s*(it\b|test\b|testWidgets\b|func Test\w+|def test_\w+|@(Parameterized)?Test\b|#\[(tokio::)?test\]|#\[Test\]|\[(Fact|Theory|Test|TestMethod)\b|public function test\w+)/;

/** Lo que la persona debe saber aunque todo pase: dependencias nuevas y pruebas quitadas. */
export function notices(diff: string): string[] {
  const lines = changedLines(diff);
  const dependencies = newDependencies(lines);
  const tests = (added: boolean) => lines.filter((line) => line.added === added && TEST_FILE.test(line.file) && TEST_CASE.test(line.text)).length;
  const lost = tests(false) - tests(true);
  return [
    ...(dependencies.length > 0 ? [`Dependencias nuevas: ${dependencies.join(', ')}. Comprueba que existan de verdad y quién las mantiene`] : []),
    ...lines.filter(({ added, file, text }) => added && !/\.(md|txt)$/.test(file) && DESTRUCTIVE.test(text)).map((line) => `${where(line)} borra o cambia datos guardados. Volver a la versión anterior no los recupera`),
    ...(lost > 0 ? [`El cambio quita ${lost} prueba(s) que ya existían`] : []),
  ];
}
