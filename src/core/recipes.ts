import type { Config } from './config.ts';

/** Una carpeta del proyecto con su propio lenguaje, vista desde adentro. */
export interface Place {
  /** '' es la raíz; las demás terminan en `/`. */
  readonly folder: string;
  readonly files: readonly string[];
  /** Lo que dice un archivo donde se declaran dependencias, o ''. */
  readonly text: (file: string) => string;
  /** Los comandos correrán en Windows, no dentro de un contenedor. */
  readonly windows: boolean;
}

/** Lo que una tecnología necesita para pasar por los controles. Las rutas y los comandos son desde su carpeta. */
export interface Part {
  readonly name: string;
  readonly setup: string | null;
  readonly gates: readonly { readonly name: string; readonly run: string }[];
  readonly acceptance: Pick<Config['acceptance'], 'run' | 'one' | 'paths' | 'separator'> & { readonly e2e?: string[] | null };
  readonly lessons: Config['lessons'];
  /** Archivos de reglas que el constructor no puede aflojar. */
  readonly rules: readonly string[];
  /** Carpetas que crean sus herramientas y que Git debe ignorar. */
  readonly makes: readonly string[];
  /** null: no hay una imagen oficial con todo lo que pide. */
  readonly image: string | null;
  /** Dónde guarda lo que descarga. Aislado, debe quedar en la copia: el contenedor se borra al terminar. */
  readonly cache: Readonly<Record<string, string>>;
  /** Carpetas con pantallas, si siempre las tiene. */
  readonly screens: readonly string[];
  /** Controles que esta tecnología debería tener. */
  readonly expected: readonly string[];
  readonly app?: { readonly start: string; readonly url: string } | null;
}

type Recipe = (place: Place) => Part;
const CACHE = '/proyecto/.factory/cache';
const gate = (name: string, run: string) => ({ name, run });
const has = (place: Place, pattern: RegExp): boolean => place.files.some((file) => pattern.test(file));
const only = <T>(condition: boolean, ...items: T[]): T[] => (condition ? items : []);
/** Pruebas de aceptación y reglas aprendidas: el mismo comando en otra carpeta. */
const suites = (separator: '-' | '_', paths: (folder: string) => string, run: (folder: string) => string, one: (folder: string) => string, names: readonly [acceptance: string, lessons: string] = ['tests/acceptance', 'tests/lessons']) => ({
  acceptance: { run: run(names[0]), one: one(names[0]), paths: [paths(names[0])], separator },
  lessons: { run: run(names[1]), paths: [paths(names[1])] },
});
const inside = (folder: string): string => `${folder}/**`;
const need = (found: boolean, what: string): void => {
  if (!found) throw new Error(`El proyecto no tiene ${what}, y sin eso nadie puede saber si un cambio sirve. Instálalo, guárdalo en Git y corre otra vez: factory preparar`);
};

const python: Recipe = (place) => {
  const text = ['pyproject.toml', 'requirements.txt', 'requirements-dev.txt'].map(place.text).join('\n');
  need(/\bpytest\b/.test(text), 'pytest');
  const [setup, start] = pythonTools(place);
  const run = (folder: string): string => `${start}python -m pytest --import-mode=importlib ${folder}`;
  return {
    name: 'Python', setup,
    gates: [
      ...only(/\bmypy\b/.test(text), gate('tipos', `${start}python -m mypy .`)),
      ...only(/\bpyright\b/.test(text), gate('tipos', `${start}pyright`)),
      ...only(/\bruff\b/.test(text), gate('linter', `${start}python -m ruff check .`)),
      gate('pruebas', `${start}python -m pytest --ignore=tests/acceptance --ignore=tests/lessons`),
    ],
    ...suites('_', inside, run, (folder) => `${run(folder)} -k "{name}"`),
    rules: ['mypy.ini', 'ruff.toml', '.ruff.toml', 'pytest.ini', 'pyrightconfig.json'],
    makes: ['.venv', '__pycache__', '.pytest_cache'],
    image: 'python:3.13-bookworm', cache: { UV_CACHE_DIR: `${CACHE}/uv`, POETRY_VIRTUALENVS_IN_PROJECT: 'true' }, screens: [], expected: ['tipos', 'linter'],
  };
};
/** Cómo se instala y con qué empieza cada comando. */
function pythonTools({ files, text, windows }: Place): readonly [setup: string, start: string] {
  if (files.includes('uv.lock')) return ['uv sync --frozen', 'uv run --frozen '];
  if (files.includes('poetry.lock')) return ['poetry install --no-interaction', 'poetry run '];
  const bin = windows ? '.venv\\Scripts\\' : '.venv/bin/';
  const lists = files.filter((file) => /^requirements[\w-]*\.txt$/.test(file)).map((file) => `-r ${file}`);
  const source = lists.length > 0 ? lists.join(' ') : /^\s*dev\s*=/m.test(text('pyproject.toml')) ? '-e ".[dev]"' : '-e .';
  return [`${windows ? 'python' : 'python3'} -m venv .venv && ${bin}python -m pip install -q ${source}`, bin];
}

const go: Recipe = (place) => ({
  name: 'Go', setup: 'go mod download',
  gates: [gate('tipos', 'go vet ./...'), ...only(has(place, /^\.golangci\.\w+$/), gate('linter', 'golangci-lint run')), gate('pruebas', 'go test ./...')],
  ...suites('_', inside, (folder) => `go test ./${folder}/...`, (folder) => `go test ./${folder}/... -run "{name}"`),
  rules: ['.golangci.yml', '.golangci.yaml'], makes: [],
  image: 'golang:1.26-bookworm', cache: { GOMODCACHE: `${CACHE}/go`, GOCACHE: `${CACHE}/go-build` }, screens: [], expected: ['linter'],
});

/** Cada archivo de `tests/` es su propio programa: una subcarpeta no se correría. */
const rust: Recipe = ({ files, text }) => {
  const root = text('Cargo.toml');
  const member = /^\[package\]/m.test(root) ? '' : (files.filter((file) => file.endsWith('/Cargo.toml')).find((file) => /^\[package\]/m.test(text(file)))?.replace(/Cargo\.toml$/, '') ?? '');
  const where = member === '' ? '' : ` --manifest-path ${member}Cargo.toml`;
  return {
    name: 'Rust', setup: 'cargo fetch',
    gates: [gate('linter', 'cargo clippy --workspace -- -D warnings'), gate('formato', 'cargo fmt --all --check'), gate('pruebas', 'cargo test --workspace')],
    ...suites('_', (name) => `${member}tests/${name}_*.rs`, (name) => `cargo test${where} --test "${name}_*"`, (name) => `cargo test${where} --test "${name}_*" {name}`, ['acceptance', 'lessons']),
    rules: ['clippy.toml', 'rustfmt.toml'], makes: ['target'],
    image: 'rust:1-bookworm', cache: { CARGO_HOME: `${CACHE}/cargo` }, screens: [], expected: [],
  };
};

const language = ({ files }: Place): string => (files.some((file) => file.endsWith('.kt')) ? 'kotlin' : 'java');

const maven: Recipe = (place) => {
  const tool = `${has(place, /^mvnw$/) ? (place.windows ? 'mvnw.cmd' : './mvnw') : 'mvn'} -B -q`;
  const source = `src/test/${language(place)}`;
  const run = (name: string): string => `${tool} test "-Dtest=${name}/**" -Dsurefire.failIfNoSpecifiedTests=false`;
  return {
    name: 'Java con Maven', setup: `${tool} test-compile dependency:go-offline`,
    gates: [gate('compilar', `${tool} test-compile`), gate('pruebas', `${tool} verify`)],
    ...suites('_', (name) => `${source}/${name}/**`, run, (name) => run(name).replace('/**"', '/**#*{name}*"'), ['acceptance', 'lessons']),
    rules: [], makes: ['target'],
    image: 'maven:3-eclipse-temurin-21', cache: { MAVEN_ARGS: `-Dmaven.repo.local=${CACHE}/m2` }, screens: [], expected: [],
  };
};

const BUILD = /build\.gradle(\.kts)?$/;
/** El módulo donde van las pruebas: el de la aplicación de Android o el primero que tiene código. */
function gradleModule({ files, text }: Place): { readonly folder: string; readonly android: boolean } {
  const builds = files.filter((file) => BUILD.test(file));
  const android = builds.find((file) => /com\.android\.application|plugins\.android\.application\)(?!\s*apply false)/.test(text(file)));
  const coded = builds.find((file) => files.some((other) => other.startsWith(`${file.replace(BUILD, '')}src/`)));
  return { folder: (android ?? coded ?? '').replace(BUILD, ''), android: android !== undefined };
}

const gradle: Recipe = (place) => {
  const { folder, android } = gradleModule(place);
  const tool = has(place, /^gradlew$/) ? (place.windows ? 'gradlew.bat' : './gradlew') : 'gradle';
  const task = `${folder === '' ? '' : `:${folder.slice(0, -1).replaceAll('/', ':')}:`}${android ? 'testDebugUnitTest' : 'test'}`;
  const source = `${folder}src/test/${language(place)}`;
  return {
    setup: null,
    ...suites('_', (name) => `${source}/${name}/**`, (name) => `${tool} ${task} --tests "${name}.*"`, (name) => `${tool} ${task} --tests "${name}.*{name}*"`, ['acceptance', 'lessons']),
    rules: ['config/**', 'detekt.yml'], makes: ['build', '.gradle'], cache: { GRADLE_USER_HOME: `${CACHE}/gradle` }, expected: [],
    ...(android
      ? {
          name: 'Android', image: null,
          gates: [gate('linter', `${tool} lintDebug`), gate('compilar', `${tool} assembleDebug`), gate('pruebas', `${tool} testDebugUnitTest`)],
          screens: [`${folder}src/main/res/**`, `${folder}src/main/**/ui/**`, `${folder}src/main/**/*Screen.kt`, `${folder}src/main/**/*Activity.kt`],
        }
      : { name: 'Java o Kotlin con Gradle', image: 'gradle:8-jdk21', gates: [gate('compilar y pruebas', `${tool} check`)], screens: [] }),
  };
};

const php: Recipe = ({ text, files }) => {
  const list = text('composer.json');
  const pest = list.includes('"pestphp/pest"');
  need(pest || list.includes('"phpunit/phpunit"'), 'PHPUnit ni Pest');
  const run = (folder: string): string => `php vendor/bin/${pest ? 'pest' : 'phpunit'} ${folder}`;
  return {
    name: 'PHP', setup: 'composer install --no-interaction --no-progress',
    gates: [
      ...only(/phpstan|larastan/.test(list), gate('tipos', 'php vendor/bin/phpstan analyse --no-progress')),
      ...only(list.includes('"laravel/pint"'), gate('linter', 'php vendor/bin/pint --test')),
      gate('pruebas', run(files.some((file) => file.startsWith('tests/Unit/')) ? 'tests/Unit' : 'tests')),
    ],
    ...suites('_', inside, run, (folder) => `${run(folder)} --filter "{name}"`),
    rules: ['phpstan.neon', 'phpstan.neon.dist', 'pint.json', 'phpunit.xml', 'phpunit.xml.dist'], makes: ['vendor', '.phpunit.cache', '.phpunit.result.cache'],
    image: 'composer:2', cache: {}, screens: [], expected: ['tipos', 'linter'],
  };
};

const ruby: Recipe = ({ text, files }) => {
  const list = text('Gemfile');
  const rspec = /rspec/.test(list);
  need(rspec || files.includes('bin/rails'), 'RSpec ni las pruebas de Rails');
  const base = rspec ? 'spec' : 'test';
  const run = (folder: string): string => (rspec ? `bundle exec rspec ${folder}` : `bundle exec rails test ${folder}`);
  return {
    name: 'Ruby', setup: 'bundle install',
    gates: [...only(/rubocop/.test(list), gate('linter', 'bundle exec rubocop')), gate('pruebas', rspec ? 'bundle exec rspec' : 'bundle exec rails test')],
    ...suites(rspec ? '-' : '_', inside, run, (folder) => `${run(folder)} ${rspec ? '-e "{name}"' : '-n "/{name}/"'}`, [`${base}/acceptance`, `${base}/lessons`]),
    rules: ['.rubocop.yml', '.rspec'], makes: ['vendor/bundle', 'log', 'tmp'],
    image: 'ruby:3.4-bookworm', cache: { BUNDLE_PATH: `${CACHE}/gems` }, screens: [], expected: ['linter'],
  };
};

const dotnet: Recipe = ({ files, text }) => {
  const project = files.filter((file) => file.endsWith('.csproj')).find((file) => text(file).includes('Microsoft.NET.Test.Sdk'));
  need(project !== undefined, 'un proyecto de pruebas de .NET');
  const folder = (project ?? '').replace(/[^/]+$/, '');
  return {
    name: '.NET', setup: 'dotnet restore',
    gates: [gate('compilar', 'dotnet build --no-restore -warnaserror'), gate('formato', 'dotnet format --no-restore --verify-no-changes'), gate('pruebas', 'dotnet test --no-restore')],
    ...suites('_', (name) => `${folder}${name}/**`, (name) => `dotnet test --no-restore --filter "FullyQualifiedName~.${name}."`, (name) => `dotnet test --no-restore --filter "FullyQualifiedName~.${name}.&FullyQualifiedName~{name}"`, ['Acceptance', 'Lessons']),
    rules: ['.editorconfig', 'Directory.Build.props'], makes: ['bin', 'obj'],
    image: 'mcr.microsoft.com/dotnet/sdk:10.0', cache: { NUGET_PACKAGES: `${CACHE}/nuget` }, screens: [], expected: [],
  };
};

const dart: Recipe = ({ text }) => {
  const flutter = /^\s*sdk:\s*flutter/m.test(text('pubspec.yaml'));
  const tool = flutter ? 'flutter' : 'dart';
  return {
    name: flutter ? 'Flutter' : 'Dart', setup: `${tool} pub get`,
    gates: [gate('tipos y linter', `${tool} analyze`), gate('pruebas', `${tool} test`)],
    ...suites('-', inside, (folder) => `${tool} test ${folder}`, (folder) => `${tool} test ${folder} --name "{name}"`, ['test/acceptance', 'test/lessons']),
    rules: ['analysis_options.yaml'], makes: ['.dart_tool', 'build'],
    image: flutter ? null : 'dart:stable', cache: { PUB_CACHE: `${CACHE}/pub` },
    expected: [],
    screens: flutter ? ['lib/**', 'assets/**', 'fonts/**'] : [],
  };
};

/** El archivo que delata cada tecnología. El primero que aparece en una carpeta decide. */
export const RECIPES: readonly (readonly [RegExp, Recipe])[] = [
  [/^pubspec\.yaml$/, dart],
  [/^(pyproject\.toml|requirements\.txt)$/, python],
  [/^go\.mod$/, go],
  [/^Cargo\.toml$/, rust],
  [/^pom\.xml$/, maven],
  [/^(settings|build)\.gradle(\.kts)?$/, gradle],
  [/^composer\.json$/, php],
  [/^Gemfile$/, ruby],
  [/^[^/]+\.(slnx?|csproj)$/, dotnet],
];
