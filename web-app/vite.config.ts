import { createReadStream, cpSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const kuromojiDictDir = fileURLToPath(
  new URL('./node_modules/kuromoji/dict', import.meta.url),
);

function kuromojiDictionaryPlugin(): Plugin {
  return {
    name: 'kuromoji-dictionary',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = decodeURIComponent((request.url ?? '').split('?')[0]);
        const prefix = '/kuromoji-dict/';
        if (!pathname.startsWith(prefix)) {
          next();
          return;
        }
        const name = path.basename(pathname.slice(prefix.length));
        if (!name.endsWith('.dat.gz')) {
          next();
          return;
        }
        const filePath = path.join(kuromojiDictDir, name);
        if (!existsSync(filePath)) {
          response.statusCode = 404;
          response.end();
          return;
        }
        response.setHeader('Content-Type', 'application/octet-stream');
        response.setHeader('Content-Length', statSync(filePath).size);
        createReadStream(filePath).pipe(response);
      });
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve('dist');
      cpSync(kuromojiDictDir, path.join(outDir, 'kuromoji-dict'), { recursive: true });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    target: 'es2022',
  },
  resolve:
    mode === 'test'
      ? undefined
      : {
          alias: {
            kuromoji: path.join(
              path.dirname(fileURLToPath(new URL('./package.json', import.meta.url))),
              'node_modules/kuromoji/build/kuromoji.js',
            ),
          },
        },
  plugins: [kuromojiDictionaryPlugin()],
}));
