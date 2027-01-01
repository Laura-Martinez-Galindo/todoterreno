import type { ChangedLine } from './diff.ts';

/** Cómo declara una dependencia cada tecnología, en una línea. El primer grupo es su nombre. */
const DECLARES: readonly (readonly [file: RegExp, line: RegExp])[] = [
  [/(^|\/)(package|composer)\.json$/, /^\s*"([@\w./-]+)":\s*"[\^~>=v]*\s?\d/],
  [/(^|\/)requirements[\w-]*\.txt$/, /^([A-Za-z][\w.-]*)(\[[\w,-]+\])?\s*([=<>~!]|$)/],
  [/(^|\/)pyproject\.toml$/, /^\s*(?:[\w-]+\s*=\s*\[\s*)?"([A-Za-z][\w.-]*)(?:\[[\w,-]+\])?\s*[=<>~!]/],
  [/(^|\/)go\.mod$/, /^\s*(?:require\s+)?([\w-]+\.[\w./-]+) v\d(?!.*\/\/ indirect)/],
  [/(^|\/)Cargo\.toml$/, /^((?!version|edition|resolver|rust-version|name|license|description)[\w-]+)\s*=\s*(?:"[\^~=]?\d|\{.*\b(?:version|git|path)\s*=)/],
  [/(^|\/)pubspec\.yaml$/, /^ {2}((?!sdk|flutter)\w+):\s*(?:['"]?[\^>\d]|any\b)/],
  [/(^|\/)Gemfile$/, /^\s*gem ['"]([\w-]+)/],
  [/\.(cs|fs|vb)proj$|(^|\/)Directory\.Packages\.props$/, /<Package(?:Reference|Version)\s+Include="([^"]+)"/],
  [/(^|\/)pom\.xml$/, /^\s*<artifactId>([^<]+)</],
  [/\.gradle(\.kts)?$/, /^\s*\w*(?:[iI]mplementation|[aA]pi|[oO]nly|ksp|kapt)\s*\(?\s*["']([^"':]+:[^"':]+)/],
  [/(^|\/)libs\.versions\.toml$/, /\bmodule\s*=\s*"([^"]+)"/],
];

const nameIn = ({ file, text }: ChangedLine): string | undefined => DECLARES.find(([path]) => path.test(file))?.[1].exec(text)?.[1];

/** Dependencias que antes no estaban. Un modelo a veces inventa el nombre de una, y otra persona puede haberlo registrado. */
export function newDependencies(lines: readonly ChangedLine[]): string[] {
  const names = (added: boolean): string[] => lines.filter((line) => line.added === added).map(nameIn).filter((name) => name !== undefined);
  const old = new Set(names(false));
  return [...new Set(names(true))].filter((name) => name !== 'version' && !old.has(name));
}
