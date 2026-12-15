const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const docs = process.env.TS_DOCS || path.join(__dirname, '..', 'docs');
const html = fs.readFileSync(path.join(docs, 'body/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(docs, 'body/assets/editor-workspace.js'), 'utf8');
const parser = html.slice(html.indexOf('  function isHorizontalRule('), html.indexOf("  let pageRatio="));
const core = require(path.resolve(docs, 'core.js'));
function node(tag, value = '') {
  return {
    tag, value, dataset: {}, children: [], classList: {add() {}},
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.append(child); },
    set textContent(value) { this.value = value; },
    get textContent() { return this.value + this.children.map(child => child.textContent).join(''); }
  };
}
const document = {createElement: node, createTextNode: value => node('#text', value)};
const editor = vm.runInNewContext(workspace + '\nwindow.EditorWorkspace', {window:{}});
function parse(input) {
  return vm.runInNewContext(parser + '\nmarkdownBlocks(input)', {
    document, input, articleImages:{}, window:{EditorWorkspace:editor}
  }, {timeout:200});
}

test('incomplete headings and unrecognized fence and image syntax remain editable', () => {
  const text = '# \n~~~js extra\n![图](有 空格.png)';
  const [paragraph] = parse(text);
  assert.equal(paragraph.tag, 'p');
  assert.equal(paragraph.textContent, text);
});

test('an arrow in a regular sentence stays in the paragraph while box art still renders as a diagram', () => {
  const text = '完成调研 → 复盘\n再发布 ← 结论';
  const [paragraph] = parse(text);
  assert.equal(paragraph.tag, 'p');
  assert.equal(paragraph.textContent, text);
  assert.equal(parse('┌─┐\n│→│\n└─┘')[0].tag, 'pre');
});

test('adding a page break with selected text preserves the selected characters', () => {
  const edit = editor.insertPageBreak('甲乙丙', 1, 2);
  assert.equal(edit.value, '甲\n\n<!-- pagebreak -->\n\n乙丙');
});

test('manual page markers respect line and fenced code boundaries', () => {
  const inline = '夹在 <!-- pagebreak --> 句子里';
  const code = ['```', '<!-- pagebreak -->', '```'].join('\n');
  const text = [inline, code, '<!-- pagebreak -->', '下一页'].join('\n');
  assert.deepEqual([...editor.splitManualPages(text)], [inline + '\n' + code, '下一页']);
});

test('highlighting separate headings and paragraphs preserves line syntax and nested emphasis', () => {
  const input = '# 第一行\n\n第二行 **重点**';
  const formatted = editor.toggleFormat(input, 0, input.length, 'highlight');
  assert.equal(formatted.value, '# ==第一行==\n\n==第二行 **重点**==');
  const [, paragraph] = parse(formatted.value);
  const mark = paragraph.children.find(child => child.tag === 'mark');
  assert.equal(mark.children.find(child => child.tag === 'strong').textContent, '重点');
  assert.equal(paragraph.textContent, '第二行 重点');
});

test('image captions preserve escaped brackets in filenames', () => {
  const [figure] = parse(String.raw`![数据\[图\]](img-1)`);
  assert.equal(figure.tag, 'figure');
  assert.equal(figure.children.find(child => child.tag === 'figcaption').textContent, '数据[图]');
});

test('highlight dimensions round trip and have defaults for old projects', () => {
  const base = {
    schemaVersion: 1, images:{}, imageIndex:0,
    state:{text:'示例', fs:46, ls:0.5, lh:1.75, pg:58, customColor:'#222222',
      headingColor:'#ffffff', customTextColor:'#eeeeee', bodyBackground:'dark',
      align:'left', weight:'400', vAlign:'center', textMode:'auto', bodyFont:'chill', archiveNum:''}
  };
  assert.equal(core.validateBody(base).state.highlightPadding, '0.22');
  assert.equal(core.validateBody(base).state.highlightThickness, '96');
  const state = core.validateBody({...base, state:{...base.state, highlightPadding:'0.3', highlightThickness:'40'}}).state;
  assert.equal(state.highlightPadding,'0.3');
  assert.equal(state.highlightThickness,'40');
  assert.equal(core.validateBody({...base, state:{...base.state, highlightThickness:'100'}}).state.highlightThickness, '100');
});
