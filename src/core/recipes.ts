import { androidApp, CACHE, gate, has, inside, need, only, type Place, type Recipe, suites } from './recipe.ts';
import { gradle, maven } from './recipes-jvm.ts';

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
    image: 'mcr.microsoft.com/devcontainers/rust:1-bookworm', cache: { CARGO_HOME: `${CACHE}/cargo` }, screens: [], expected: [],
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
    ...(flutter ? { platform: 'celular' as const, app: androidApp(text('android/app/build.gradle.kts') || text('android/app/build.gradle'), 'flutter build apk --debug', 'build/app/outputs/flutter-apk/app-debug.apk') } : {}),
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
