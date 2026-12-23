//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import react from '@vitejs/plugin-react-swc';
import { rayfinLocalDev } from '@microsoft/rayfin-local-dev/vite';
import { defineConfig, type PluginOption } from 'vite';
import license from 'rollup-plugin-license';

import { readFileSync } from 'fs';
import { resolve } from 'path';

const projectRoot = process.env.PROJECT_ROOT || import.meta.dirname;

// Dev-only middleware: makes the local Vite server compatible with browsers that
// enforce Local Network Access (LNA) checks when a public origin (the Fabric portal)
// embeds an iframe pointing at http://localhost. Sets the LNA opt-in response header
// on every response and short-circuits the corresponding preflight OPTIONS request.
// This is required for fetch/XHR subresources from the embedded app — top-level
// iframe navigations additionally require launching Chromium with the
// `--disable-features=...LocalNetworkAccessChecks` flag (a browser flag your test tooling must set).
const localNetworkAccessPlugin: PluginOption = {
  name: 'local-network-access-headers',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      if (
        req.method === 'OPTIONS' &&
        req.headers['access-control-request-private-network']
      ) {
        const origin = req.headers.origin || '*';
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          req.headers['access-control-request-headers'] || '*'
        );
        res.statusCode = 204;
        res.end();
        return;
      }
      next();
    });
  },
};

/** Where the public demo lives. Previews of a link need full addresses. */
const DEMO_ADDRESS = 'https://arifsarfaraz.github.io/faultline/';

/** The demo has no Fabric settings to load, and gets a picture when shared. */
const demoPage: PluginOption = {
  name: 'demo-page',
  transformIndexHtml: (html) => ({
    html: html.replace(
      /\s*<!-- Start fetching runtime config[\s\S]*?crossorigin \/>/,
      ''
    ),
    tags: Object.entries({
      'og:type': 'website',
      'og:url': DEMO_ADDRESS,
      'og:title': 'Faultline: supply-chain disruption control tower',
      'og:description':
        'Live earthquakes and storms, the supplier sites they hit, what that costs and the last day to decide.',
      'og:image': `${DEMO_ADDRESS}preview.png`,
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt':
        'A sea chart of East Asia with an earthquake under a chip plant, and $9.8M of lost profit',
      'twitter:card': 'summary_large_image',
    }).map(([property, content]) => ({
      tag: 'meta',
      attrs: { [property.startsWith('og:') ? 'property' : 'name']: property, content },
      // After the charset, which must come early.
      injectTo: 'head' as const,
    })),
  }),
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'preview.png',
      source: readFileSync(resolve(projectRoot, '../../docs/images/preview.png')),
    });
  },
};

/** Shipped as files, not as code, so the licence plugin does not see them. */
const SHIPPED_FILES = ['@fontsource-variable/sofia-sans', 'world-atlas'];

function licencesOfFiles(): string[] {
  return SHIPPED_FILES.map((name) => {
    const file = resolve(projectRoot, '../../node_modules', name, 'LICENSE');
    return `${name}\n\n${readFileSync(file, 'utf8').trim()}`;
  });
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // The demo can be put in any folder of any web server.
  base: mode === 'demo' ? './' : '/',
  // Nor may it pick up the workspace of whoever builds it.
  envDir: mode === 'demo' ? false : undefined,
  plugins: [
    react(),
    // The demo needs no Fabric sign-in, and may run beside the real one.
    mode === 'demo' ? demoPage : rayfinLocalDev({ autoLogin: true }),
    localNetworkAccessPlugin,
  ],
  resolve: {
    alias: {
      '@': resolve(projectRoot, 'src'),
    },
    // Capability packages are linked during monorepo development. Force their
    // React imports onto the app's instance so production builds cannot bundle
    // a second dispatcher and fail hooks at runtime.
    dedupe: ['react', 'react-dom'],
  },
  build: {
    commonjsOptions: {
      include: [/node_modules/],
    },
    rollupOptions: {
      plugins: [
        license({
          thirdParty: {
            multipleVersions: true,
            output: {
              file: resolve(
                projectRoot,
                mode === 'demo' ? 'dist-demo' : 'dist',
                'THIRD_PARTY_NOTICES.txt'
              ),
              template(dependencies) {
                return (
                  'This file was auto-generated at build time.\n\n' +
                  dependencies
                    .map((dep) => {
                      const lines = [
                        `${dep.name}@${dep.version}`,
                        `License: ${dep.license || 'UNKNOWN'}`,
                      ];
                      if (dep.author) {
                        lines.push(
                          `Author: ${typeof dep.author === 'string' ? dep.author : dep.author.text()}`
                        );
                      }
                      if (dep.noticeText) {
                        lines.push('', 'NOTICE:', dep.noticeText.trim());
                      }
                      if (dep.licenseText) {
                        lines.push('', dep.licenseText.trim());
                      }
                      return lines.join('\n');
                    })
                    .concat(licencesOfFiles())
                    .join('\n\n' + '='.repeat(60) + '\n\n')
                );
              },
            },
          },
        }),
      ],
    },
  },
}));
