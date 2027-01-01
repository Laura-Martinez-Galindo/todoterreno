import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { freePort } from '../../src/adapters/launch.ts';
import { openAny } from '../../src/adapters/open.ts';
import { inspectProject } from '../../src/adapters/prepare.ts';
import { configSchema } from '../../src/core/config.ts';
import { prepareConfig } from '../../src/core/prepare.ts';
import { handsOf, press } from '../mcp.ts';
import { newRepo } from '../support.ts';

/** Con las herramientas de verdad, que pesan mucho: corren en GitHub o con APARATOS=electron,android. */
const wanted = (process.env['APARATOS'] ?? '').split(',');
const skip = (name: string): string | false => (wanted.includes(name) ? false : `corre con APARATOS=${name}`);
const bare = { isolation: null, env: [] };
const told = { business: 'x', size: '', delicate: '', rules: '', pulls: false, url: '' };
const run = (command: string, cwd: string): void => { execFileSync(command, { cwd, shell: true, stdio: 'inherit' }); };
const ROOT = process.platform === 'linux' ? ' --no-sandbox' : '';

test('QA usa una ventana de Electron', { skip: skip('electron'), timeout: 600_000 }, async () => {
  const port = await freePort();
  const page = 'data:text/html,<h1>Pedidos</h1><button onclick="document.querySelector(`h1`).textContent=`Guardado`">Guardar</button>';
  const repo = await newRepo({
    'package.json': '{"name":"ventana","main":"main.cjs","private":true}',
    'main.cjs': `const { app, BrowserWindow } = require('electron');\napp.whenReady().then(() => new BrowserWindow({ width: 800, height: 600 }).loadURL(${JSON.stringify(page)}));\n`,
  });
  run('npm install --no-fund --no-audit electron@latest', repo);
  const opened = await openAny({ kind: 'escritorio', start: `npx electron .${ROOT} --remote-debugging-port=${port}`, port, server: null, waitSeconds: 90 }, repo, join(repo, 'evidencia'), bare);
  assert.ok('url' in opened, JSON.stringify(opened));
  const hands = await handsOf(opened.browser);
  try {
    await press(hands, 'Guardar');
    assert.match(await hands.use('browser_snapshot'), /Guardado/);
    await hands.use('browser_take_screenshot');
    assert.ok((await opened.screenshots()).some((name) => name.endsWith('.png')));
  } finally {
    hands.close();
    await opened.close();
  }
});

const MAIN = `import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

void main() => runApp(const MaterialApp(home: Orders()));

class Orders extends StatefulWidget {
  const Orders({super.key});
  @override
  State<Orders> createState() => _OrdersState();
}

class _OrdersState extends State<Orders> {
  final name = TextEditingController();
  String saved = 'Sin pedidos';
  Future<void> fetch() async {
    String answer;
    try {
      final client = HttpClient()..connectionTimeout = const Duration(seconds: 3);
      final response = await (await client.getUrl(Uri.parse('http://localhost:PUERTO/'))).close();
      answer = await response.transform(utf8.decoder).join();
    } on Exception {
      answer = 'Sin señal';
    }
    setState(() => saved = answer);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Pedidos')),
        body: Column(children: [
          Text(saved),
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Cliente')),
          ElevatedButton(onPressed: () => setState(() => saved = 'Guardado para \${name.text}'), child: const Text('Guardar')),
          ElevatedButton(onPressed: fetch, child: const Text('Traer')),
          Expanded(child: SizedBox.expand(child: ElevatedButton(onPressed: () => Process.killPid(pid, ProcessSignal.sigsegv), child: const Text('Romper')))),
        ]),
      );
}
`;
const numberOf = (screen: string, name: RegExp): number => {
  const line = screen.split('\n').find((item) => name.test(item));
  assert.ok(line !== undefined, `No está ${name.source} en:\n${screen}`);
  return Number(/^\d+/.exec(line)?.[0]);
};

test('QA usa una aplicación de Flutter en un emulador de Android', { skip: skip('android'), timeout: 1_500_000 }, async () => {
  const repo = await newRepo();
  const port = await freePort();
  run('flutter create --platforms=android --org co.ejemplo --project-name pedidos .', repo);
  await writeFile(join(repo, 'lib', 'main.dart'), MAIN.replace('PUERTO', String(port)));
  await writeFile(join(repo, 'servidor.cjs'), `require('node:http').createServer((_, response) => response.end('Del servidor')).listen(${port}, '127.0.0.1');`);
  run('git add -A', repo);
  const { platform, app } = configSchema.parse(prepareConfig({ ...(await inspectProject(repo)), docker: false }, told).config);
  assert.equal(platform, 'celular');
  assert.ok(app !== null && 'kind' in app && app.kind === 'android' && app.package === 'co.ejemplo.pedidos', JSON.stringify(app));
  const opened = await openAny({ ...app, waitSeconds: 600, server: { start: 'node servidor.cjs', url: `http://127.0.0.1:${port}/`, waitSeconds: 30 } }, repo, join(repo, 'evidencia'), bare);
  assert.ok('url' in opened, JSON.stringify(opened));
  const hands = await handsOf(opened.browser);
  try {
    let screen = await hands.use('ver');
    for (let count = 0; count < 20 && !screen.includes('Guardar'); count++) screen = await hands.use('ver');
    console.log(screen, await hands.use('cierres'));
    if (!screen.includes('Guardar')) {
      console.log((await hands.use('captura')).slice(0, 300));
      for (const name of await opened.screenshots()) {
        await opened.keep('fallo', [name]);
        console.log((await readFile(join(repo, 'evidencia', 'fallo', name))).toString('base64'));
      }
    }
    await hands.use('tocar', { elemento: numberOf(screen, /EditText/) });
    screen = await hands.use('escribir', { texto: "Ana d'Or" });
    await hands.use('tecla', { tecla: 'atras' });
    screen = await hands.use('ver');
    screen = await hands.use('tocar', { elemento: numberOf(screen, /Guardar/) });
    assert.match(screen, /Guardado para Ana d'Or/);
    assert.match(await hands.use('escribir', { texto: 'ñ' }), /^Error: .*tildes/);
    const fetched = async (found: RegExp): Promise<void> => {
      screen = await hands.use('tocar', { elemento: numberOf(await hands.use('ver'), /Traer/) });
      for (let count = 0; count < 5 && !found.test(screen); count++) screen = await hands.use('ver');
      assert.match(screen, found);
    };
    await fetched(/Del servidor/);
    await hands.use('condiciones', { internet: false });
    await fetched(/Sin señal/);
    await hands.use('condiciones', { internet: true });
    await fetched(/Del servidor/);
    assert.match(await hands.use('condiciones', { internet: false, horizontal: true, letra: 2, oscuro: true }), /Del servidor/);
    assert.match(await hands.use('captura'), /celular-1\.png[^]*\[image\]/);
    assert.match(await hands.use('reabrir', { borrarDatos: true }), /Sin pedidos/);
    assert.equal(await hands.use('cierres'), 'No se cerró sola');
    assert.deepEqual(await opened.screenshots(), ['celular-1.png']);
    const [stumble] = await opened.wander(1);
    assert.match(stumble?.what ?? '', /se cerró sola/, 'los toques al azar no encontraron el botón que la rompe');
    assert.match(await hands.use('cierres'), /co\.ejemplo\.pedidos/);
    console.log(stumble);
  } finally {
    hands.close();
    await opened.close();
  }
});
