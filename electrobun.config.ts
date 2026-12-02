import type { ElectrobunConfig } from 'electrobun';

export default {
  app: {
    name: 'Sukulinja',
    identifier: 'com.sukulinja.app',
    version: '0.1.0'
  },

  runtime: {
    exitOnLastWindowClosed: true
  },

  build: {
    // Not 'cottontail', the default of 2.x. The server process serves the
    // client from Bun.serve with a raised idleTimeout (src/server/index.ts),
    // and uses bun:sqlite. So it is not portable JavaScript. Electrobun
    // packages its own pinned Bun for it (see docs/adr/0007).
    mainProcess: 'bun',

    bun: {
      entrypoint: 'src/server/index.ts'
    },

    views: {
      app: {
        entrypoint: 'src/client/index.ts'
      }
    },

    copy: {
      'src/client/index.html': 'views/app/index.html',
      'src/client/styles.css': 'views/app/styles.css',
      // The demo of a new data folder (see src/server/datasets/demo.ts).
      'resources/demo': 'demo'
    },

    mac: {
      defaultRenderer: 'native',
      icons: 'resources/icon.iconset',
      // install:app copies the .app bundle directly to /Applications. So the
      // disk image of a stable build is never used.
      createDmg: false,

      // The signature runs only for stable builds. A dev build never gets a
      // signature, for any value here. So the signed path is `bun run
      // install:app`. The identity comes from ELECTROBUN_DEVELOPER_ID. That
      // script sets its default to the self-signed identity from `bun run cert
      // --create`.
      //
      // notarize stays false, because it needs a real Developer ID certificate.
      // This app has only the self-signed local identity.
      codesign: true,
      notarize: false,
      entitlements: {
        // The runtime of Bun uses a JIT. So the hardened runtime needs both of
        // these. Else macOS stops the signed `bun` process at launch.
        'com.apple.security.cs.allow-jit': true,
        'com.apple.security.cs.allow-unsigned-executable-memory': true
      }
    }
  }
} satisfies ElectrobunConfig;
