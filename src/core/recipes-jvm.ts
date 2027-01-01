import { androidApp, CACHE, gate, has, type Place, type Recipe, suites } from './recipe.ts';

const language = ({ files }: Place): string => (files.some((file) => file.endsWith('.kt')) ? 'kotlin' : 'java');

export const maven: Recipe = (place) => {
  const tool = `${has(place, /^mvnw$/) ? (place.windows ? 'mvnw.cmd' : './mvnw') : 'mvn'} -B -q`;
  const source = `src/test/${language(place)}`;
  const run = (name: string): string => `${tool} test "-Dtest=${name}/**" -Dsurefire.failIfNoSpecifiedTests=false`;
  return {
    name: 'Java con Maven', setup: null,
    // Un error de compilación no es de la instalación: lo dice el control. Las pruebas se cargan sin correr.
    download: `${tool} dependency:go-offline && ${tool} -fn test-compile surefire:test -Djunit.platform.execution.dryRun.enabled=true`,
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

export const gradle: Recipe = (place) => {
  const { text } = place;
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
          name: 'Android', image: null, platform: 'celular', app: androidApp(text(`${folder}build.gradle.kts`) || text(`${folder}build.gradle`), `${tool} assembleDebug`, `${folder}build/outputs/apk/debug/app-debug.apk`),
          gates: [gate('linter', `${tool} lintDebug`), gate('compilar', `${tool} assembleDebug`), gate('pruebas', `${tool} testDebugUnitTest`)],
          screens: [`${folder}src/main/res/**`, `${folder}src/main/**/ui/**`, `${folder}src/main/**/*Screen.kt`, `${folder}src/main/**/*Activity.kt`],
        }
      : { name: 'Java o Kotlin con Gradle', image: 'gradle:8-jdk21', download: `${tool} -q check test --test-dry-run --continue || ${tool} -q dependencies`, gates: [gate('compilar y pruebas', `${tool} check`)], screens: [] }),
  };
};
