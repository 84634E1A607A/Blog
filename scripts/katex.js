const fs = require('node:fs');
const path = require('node:path');
const katex = require('katex');
const markdownItKatex = require('@vscode/markdown-it-katex').default;

// Hexo calls this filter for every render, reusing the same parser.
const configured = new WeakSet();
hexo.extend.filter.register('markdown-it:renderer', md => {
  if (!configured.has(md)) {
    md.use(markdownItKatex, { katex });
    configured.add(md);
  }
});

// Serve fonts relative to the stylesheet from the same KaTeX build.
hexo.extend.generator.register('katex', () => {
  const dist = path.dirname(require.resolve('katex'));
  const fonts = fs.readdirSync(path.join(dist, 'fonts'));
  return ['katex.min.css', ...fonts.map(name => 'fonts/' + name)].map(file => ({
    path: 'katex/' + file,
    data: () => fs.createReadStream(path.join(dist, file))
  }));
});
