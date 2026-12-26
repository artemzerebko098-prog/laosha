import test from 'node:test';
import assert from 'node:assert/strict';
import { dictionary } from '../data/dictionary.js';
import { suggestWords } from '../shared/pinyin.js';

const ADDED_HANZI = ["力","木","火","丁","刀","又","土","干部","厂长","售货员","遍","打球","打","球","抱歉","恐怕","行","奶奶","外婆","英国","美国","法国","日本","跟我念","打开书","你们念","懂不懂","懂了","不懂","他的","工人","商人","律师","俄罗斯","外语","这儿","晚","厕所","洗手间","卫生间","饭馆","海关","进来","请问","贵姓","语言","学院","中文","女士","经理","同事","餐厅","宿舍","层","不用","有意思","天","吃饭","上课","下课","专业","美术","美","文学","照片","一共","张","当然","洗澡","开学","名片","啊","教授","教","车","词典","爷爷","工程师","外公","外国"];

test('dictionary has zero duplicate hanzi and includes all 80 added notebook words', () => {
  const hanziList = dictionary.map((w) => w.hanzi);
  const unique = new Set(hanziList);
  assert.equal(unique.size, hanziList.length, 'dictionary must not contain duplicate hanzi');
  assert.equal(dictionary.length, 407);
  for (const h of ADDED_HANZI) {
    assert.ok(unique.has(h), `missing added word: ${h}`);
  }
});

test('added notebook words are searchable by hanzi, pinyin (including u/v), and Russian', () => {
  assert.equal(suggestWords(dictionary, '海关', 3)[0]?.hanzi, '海关');
  assert.equal(suggestWords(dictionary, 'таможня', 3)[0]?.hanzi, '海关');
  assert.equal(suggestWords(dictionary, 'gongchengshi', 3)[0]?.hanzi, '工程师');
  assert.equal(suggestWords(dictionary, 'инженер', 3)[0]?.hanzi, '工程师');
  assert.equal(suggestWords(dictionary, '律师', 3)[0]?.hanzi, '律师');
  assert.equal(suggestWords(dictionary, 'lvshi', 3)[0]?.hanzi, '律师');
  assert.equal(suggestWords(dictionary, 'lushi', 3)[0]?.hanzi, '律师');
  assert.equal(suggestWords(dictionary, 'адвокат', 3)[0]?.hanzi, '律师');
  assert.equal(suggestWords(dictionary, '外婆', 3)[0]?.hanzi, '外婆');
  assert.equal(suggestWords(dictionary, 'nuer', 3)[0]?.hanzi, '女儿');
  assert.equal(suggestWords(dictionary, 'nushi', 3)[0]?.hanzi, '女士');
  assert.equal(suggestWords(dictionary, 'дама', 3)[0]?.hanzi, '女士');
  assert.equal(suggestWords(dictionary, 'daqiu', 3)[0]?.hanzi, '打球');
  assert.equal(suggestWords(dictionary, '跟我念', 3)[0]?.hanzi, '跟我念');
  assert.equal(suggestWords(dictionary, '打开书', 3)[0]?.hanzi, '打开书');
  assert.equal(suggestWords(dictionary, '懂不懂', 3)[0]?.hanzi, '懂不懂');
  assert.equal(suggestWords(dictionary, '有意思', 3)[0]?.hanzi, '有意思');
  assert.equal(suggestWords(dictionary, 'туалет', 5).some((w) => w.hanzi === '厕所'), true);
});
