// Builds docs/: the page around the tool, the tool itself, and the same tool as one file to download.
import { build } from 'esbuild'; import { readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
const text = f => readFileSync(f, 'utf8'), { version } = JSON.parse(text('package.json'));
const js = async (entry, define = {}) => (await build({ entryPoints: [entry], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', define, legalComments: 'none' })).outputFiles[0].text;
const worker = await js('src/worker.js'), app = await js('src/app.js', { __WORKER__: JSON.stringify(worker), __VERSION__: JSON.stringify(version) });
const notice = ['utif2', 'pako'].map(n => `${n}\n${text(`node_modules/${n}/LICENSE`)}`).join('\n').replaceAll('--', '- -');
const tool = text('src/index.html').replace('</head>', () => `<!-- Superpixel labeling tool ${version}\n${text('LICENSE')}\nContains third-party code:\n${notice}-->\n</head>`).replace('/*CSS*/', () => text('src/style.css')).replace('/*JS*/', () => app.replaceAll('</script', '<\\/script'));

rmSync('docs', { recursive: true, force: true }); cpSync('site', 'docs', { recursive: true, filter: f => !/demo(-worker)?\.js$/.test(f) });
for (const f of ['demo', 'demo-worker']) writeFileSync(`docs/${f}.js`, await js(`site/${f}.js`));
writeFileSync('docs/.nojekyll', ''); writeFileSync('docs/superpixel.html', tool);
writeFileSync('docs/index.html', text('site/index.html').replace('<!--SIZE-->', String(Math.round(Buffer.byteLength(tool) / 1000))));
const spot = '<div id="recent"></div>'; if (!tool.includes(spot)) throw new Error('the start screen moved: the page cannot add its links');
writeFileSync('docs/tool.html', tool.replace(spot, () => `${spot}<p class="about"><a href="./">About this tool</a> <a href="notice.html">Legal notice</a> <a href="privacy.html">Privacy</a></p>`).replace('</style>', () => '.about{margin-top:26px!important}.about a{color:inherit;margin:0 8px}</style>'));
