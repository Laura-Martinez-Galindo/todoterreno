/** El mismo ejercicio en cada lenguaje: una función que suma dos números. */
export interface Language {
  /** Si no está en este computador, se omite. */
  readonly tool: string;
  readonly files: Readonly<Record<string, string>>;
  readonly solution: string;
  readonly code: (operator: '+' | '-') => string;
  readonly test: string;
  readonly body: (name: string) => string;
  readonly gates: readonly string[];
}
const java = (name: string): string => `package acceptance;\n\nimport static org.junit.jupiter.api.Assertions.assertEquals;\n\nimport org.junit.jupiter.api.Test;\n\nclass T001Test {\n  @Test\n  void ${name}_suma() {\n    assertEquals(5, app.Sum.sum(2, 3));\n  }\n}\n`;
const jvm = {
  solution: 'src/main/java/app/Sum.java', code: (operator: string): string => `package app;\n\npublic class Sum {\n  public static int sum(int a, int b) {\n    return a ${operator} b;\n  }\n}\n`,
  test: 'src/test/java/acceptance/T001Test.java', body: java,
};
const BASE_TEST = { 'src/test/java/app/BaseTest.java': 'package app;\n\nimport org.junit.jupiter.api.Test;\n\nclass BaseTest {\n  @Test\n  void base() {}\n}\n' };
const POM = `<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion><groupId>x</groupId><artifactId>x</artifactId><version>1</version>
<properties><maven.compiler.release>17</maven.compiler.release><project.build.sourceEncoding>UTF-8</project.build.sourceEncoding></properties>
<dependencies><dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><version>5.11.4</version><scope>test</scope></dependency></dependencies>
<build><plugins><plugin><artifactId>maven-surefire-plugin</artifactId><version>3.5.2</version></plugin></plugins></build></project>\n`;
const GRADLE = `plugins { id 'java' }\nrepositories { mavenCentral() }\ndependencies {\n  testImplementation 'org.junit.jupiter:junit-jupiter:5.11.4'\n  testRuntimeOnly 'org.junit.platform:junit-platform-launcher'\n}\ntasks.named('test') { useJUnitPlatform() }\n`;
const csproj = (body: string): string => `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net8.0</TargetFramework><RollForward>LatestMajor</RollForward><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable></PropertyGroup>${body}</Project>\n`;
const reference = (name: string, version: string): string => `<PackageReference Include="${name}" Version="${version}" />`;

export const LANGUAGES: Readonly<Record<string, Language>> = {
  Python: {
    tool: process.platform === 'win32' ? 'python' : 'python3', gates: ['linter', 'pruebas'],
    files: { 'requirements.txt': 'pytest\nruff\n', 'app/__init__.py': '', 'tests/test_base.py': 'def test_base() -> None:\n    assert len("a") == 1\n', '.gitignore': '.venv/\n__pycache__/\n.pytest_cache/\n.ruff_cache/\n' },
    solution: 'app/sum.py', code: (operator) => `def sum_two(a: int, b: int) -> int:\n    return a ${operator} b\n`,
    test: 'tests/acceptance/test_t001.py', body: (name) => `from app.sum import sum_two\n\n\ndef test_${name}_suma() -> None:\n    assert sum_two(2, 3) == 5\n`,
  },
  Go: {
    tool: 'go', gates: ['tipos', 'pruebas'],
    files: { 'go.mod': 'module ejemplo\n\ngo 1.22\n', 'base.go': 'package ejemplo\n' },
    solution: 'sum.go', code: (operator) => `package ejemplo\n\nfunc Sum(a, b int) int {\n\treturn a ${operator} b\n}\n`,
    test: 'tests/acceptance/t001_test.go', body: (name) => `package acceptance\n\nimport (\n\t"testing"\n\n\t"ejemplo"\n)\n\nfunc Test${name}_suma(t *testing.T) {\n\tif ejemplo.Sum(2, 3) != 5 {\n\t\tt.Fatal("no suma")\n\t}\n}\n`,
  },
  Rust: {
    tool: 'cargo', gates: ['linter', 'formato', 'pruebas'],
    files: { 'Cargo.toml': '[package]\nname = "ejemplo"\nversion = "0.1.0"\nedition = "2021"\n', 'Cargo.lock': 'version = 3\n\n[[package]]\nname = "ejemplo"\nversion = "0.1.0"\n', 'src/lib.rs': '//! Ejemplo\n', '.gitignore': 'target/\n' },
    solution: 'src/lib.rs', code: (operator) => `pub fn sum(a: i32, b: i32) -> i32 {\n    a ${operator} b\n}\n`,
    test: 'tests/acceptance_t001.rs', body: (name) => `#![allow(non_snake_case)]\n\n#[test]\nfn ${name}_suma() {\n    assert_eq!(ejemplo::sum(2, 3), 5);\n}\n`,
  },
  Maven: { tool: 'mvn', gates: ['compilar', 'pruebas'], files: { ...BASE_TEST, 'pom.xml': POM, '.gitignore': 'target/\n' }, ...jvm },
  Gradle: { tool: 'gradle', gates: ['compilar y pruebas'], files: { ...BASE_TEST, 'settings.gradle': 'rootProject.name = "ejemplo"\n', 'build.gradle': GRADLE, 'src/main/java/app/Base.java': 'package app;\n\nclass Base {}\n', '.gitignore': 'build/\n.gradle/\n' }, ...jvm },
  PHP: {
    tool: 'composer', gates: ['pruebas'],
    files: { 'composer.json': '{"name":"x/ejemplo","autoload":{"psr-4":{"App\\\\":"src/"}},"require-dev":{"phpunit/phpunit":"*"}}', 'tests/Unit/BaseTest.php': '<?php\n\nuse PHPUnit\\Framework\\TestCase;\n\nfinal class BaseTest extends TestCase\n{\n    public function testBase(): void\n    {\n        $this->assertSame(1, strlen("a"));\n    }\n}\n', '.gitignore': 'vendor/\ncomposer.lock\n.phpunit.cache/\n.phpunit.result.cache\n' },
    solution: 'src/Sum.php', code: (operator) => `<?php\n\nnamespace App;\n\nfinal class Sum\n{\n    public static function two(int $a, int $b): int\n    {\n        return $a ${operator} $b;\n    }\n}\n`,
    test: 'tests/acceptance/T001Test.php', body: (name) => `<?php\n\nuse App\\Sum;\nuse PHPUnit\\Framework\\TestCase;\n\nfinal class T001Test extends TestCase\n{\n    public function test_${name}_suma(): void\n    {\n        $this->assertSame(5, Sum::two(2, 3));\n    }\n}\n`,
  },
  Ruby: {
    tool: 'bundle', gates: ['pruebas'],
    files: { Gemfile: 'source "https://rubygems.org"\ngem "rspec"\n', '.bundle/config': '---\nBUNDLE_PATH: "vendor/bundle"\n', '.gitignore': 'vendor/\nGemfile.lock\nlog/\ntmp/\n' },
    solution: 'lib/sum.rb', code: (operator) => `def sum(a, b) = a ${operator} b\n`,
    test: 'spec/acceptance/t001_spec.rb', body: (name) => `require_relative "../../lib/sum"\n\nRSpec.describe "sumar" do\n  it "${name}: suma" do\n    expect(sum(2, 3)).to eq 5\n  end\nend\n`,
  },
  '.NET': {
    tool: 'dotnet', gates: ['compilar', 'formato', 'pruebas'],
    files: {
      'App/App.csproj': csproj(''), 'App/Base.cs': 'namespace App;\n\npublic static class Base { }\n',
      'App.Tests/App.Tests.csproj': csproj(`<ItemGroup>${reference('Microsoft.NET.Test.Sdk', '17.12.0')}${reference('xunit', '2.9.3')}${reference('xunit.runner.visualstudio', '2.8.2')}<Using Include="Xunit" /><ProjectReference Include="../App/App.csproj" /></ItemGroup>`),
      'ejemplo.sln': `Microsoft Visual Studio Solution File, Format Version 12.00\n${[['App', '1'], ['App.Tests', '2']].map(([name = '', digit = '']) => `Project("{9A19103F-16F7-4668-BE54-9A1E7A4F7556}") = "${name}", "${name}/${name}.csproj", "{${digit.repeat(8)}-1111-1111-1111-111111111111}"\nEndProject\n`).join('')}Global\n\tGlobalSection(SolutionConfigurationPlatforms) = preSolution\n\t\tDebug|Any CPU = Debug|Any CPU\n\tEndGlobalSection\n\tGlobalSection(ProjectConfigurationPlatforms) = postSolution\n${['1', '2'].flatMap((digit) => ['ActiveCfg', 'Build.0'].map((key) => `\t\t{${digit.repeat(8)}-1111-1111-1111-111111111111}.Debug|Any CPU.${key} = Debug|Any CPU\n`)).join('')}\tEndGlobalSection\nEndGlobal\n`,
      '.gitignore': 'bin/\nobj/\n',
    },
    solution: 'App/Sum.cs', code: (operator) => `namespace App;\n\npublic static class Sum\n{\n    public static int Two(int a, int b) => a ${operator} b;\n}\n`,
    test: 'App.Tests/Acceptance/T001.cs', body: (name) => `namespace App.Tests.Acceptance;\n\npublic class T001\n{\n    [Fact]\n    public void ${name}_suma() => Assert.Equal(5, Sum.Two(2, 3));\n}\n`,
  },
  Flutter: {
    tool: 'flutter', gates: ['tipos y linter', 'pruebas'],
    files: { 'pubspec.yaml': 'name: ejemplo\npublish_to: none\nenvironment:\n  sdk: ">=3.5.0 <4.0.0"\ndependencies:\n  flutter:\n    sdk: flutter\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n', 'lib/base.dart': '', 'test/base_test.dart': "import 'package:flutter_test/flutter_test.dart';\n\nvoid main() {\n  test('base', () => expect('a'.length, 1));\n}\n", '.gitignore': '.dart_tool/\nbuild/\npubspec.lock\n.flutter-plugins-dependencies\n' },
    solution: 'lib/sum.dart', code: (operator) => `int sum(int a, int b) => a ${operator} b;\n`,
    test: 'test/acceptance/t001_test.dart', body: (name) => `import 'package:ejemplo/sum.dart';\nimport 'package:flutter_test/flutter_test.dart';\n\nvoid main() {\n  test('${name}: suma', () => expect(sum(2, 3), 5));\n}\n`,
  },
};

