# Third-party notices / Fremde Komponenten

**English:** The Android app and the Docker image include third-party components. Their licenses are compatible with AGPL-3.0-or-later.

**Deutsch:** Die Android-App und das Docker-Image enthalten fremde Komponenten. Deren Lizenzen sind mit AGPL-3.0-or-later vereinbar.

## Web app (Docker image and APK)

The build collects versions, copyright notices and full license texts of all bundled packages into `licenses.md`, which is shipped with the app (`https://<your server>/licenses.md`, or Options → About ListHaven).

| Component | License |
|---|---|
| [Svelte](https://svelte.dev), [clsx](https://github.com/lukeed/clsx) | MIT |
| [Dexie](https://dexie.org) | Apache-2.0 |
| [fractional-indexing](https://github.com/rocicorp/fractional-indexing) | CC0-1.0 |
| [Material Design Icons](https://pictogrammers.com/library/mdi/) (Pictogrammers) | Apache-2.0 |
| [Iconito Food](https://github.com/iconi-to/free-food) (grocery icons, [license text](frontend/public/iconito-license.txt)) | MIT |
| [Fluent Emoji Flat](https://github.com/microsoft/fluentui-emoji) (more grocery icons, [license text](frontend/public/fluent-emoji-license.txt)) | MIT |
| [Workbox](https://github.com/GoogleChrome/workbox) | MIT |
| [Roboto](https://github.com/googlefonts/roboto-classic), [Fredoka](https://github.com/hafontia/Fredoka-One) (fonts) | OFL-1.1 |
| [Capacitor](https://capacitorjs.com) core and plugins | MIT |

## Android app only

| Component | License |
|---|---|
| [Capacitor Android](https://capacitorjs.com) | MIT |
| [Apache Cordova Android](https://cordova.apache.org), [AndroidX](https://developer.android.com/jetpack/androidx) | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) |

## Server (Docker image only)

The exact packages and versions are in [backend/requirements.txt](backend/requirements.txt). Each installed package carries its license text in the image (`site-packages/*.dist-info`).

| License | Packages |
|---|---|
| MIT / MIT-0 | annotated-doc, annotated-types, anyio, argon2-cffi, argon2-cffi-bindings, attrs, cffi, charset-normalizer, fastapi, h11, http-ece, pydantic, pydantic-core, typing-inspection, urllib3 |
| BSD-3-Clause | click, idna, pycparser, starlette, uvicorn |
| Apache-2.0 (some also MIT or BSD) | aiohttp, aiosignal, cryptography, frozenlist, multidict, opentelemetry-api, propcache, requests, yarl |
| MPL-2.0 | certifi, py-vapid, pywebpush |
| PSF-2.0 | aiohappyeyeballs, typing-extensions |

The image is based on the official [Python image](https://hub.docker.com/_/python) (Debian).
