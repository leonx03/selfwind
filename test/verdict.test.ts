import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePins, parseVerdict } from '../src/verdict.ts';

const UNREADABLE = { pass: false, reasons: ['unreadable verdict'] };

test('strict verdict - reads a plain pass and fail', () => {
  assert.deepEqual(parseVerdict('{"verdict":"pass","reasons":[]}'), { pass: true, reasons: [] });
  assert.deepEqual(parseVerdict('{"verdict":"fail","reasons":["a","b"]}'), { pass: false, reasons: ['a', 'b'] });
});

test('strict verdict - reads a fenced block with or without a word, CRLF and trailing spaces', () => {
  assert.deepEqual(parseVerdict('```json\n{"verdict":"pass","reasons":[]}\n```'), { pass: true, reasons: [] });
  assert.deepEqual(parseVerdict('```\n{"verdict":"fail","reasons":["x"]}\n```'), { pass: false, reasons: ['x'] });
  assert.deepEqual(parseVerdict('```json  \r\n{"verdict":"pass","reasons":[]}\r\n```  \r\n'), { pass: true, reasons: [] });
  assert.deepEqual(parseVerdict('  \n{"verdict":"pass","reasons":[]}\n  '), { pass: true, reasons: [] });
});

test('strict verdict - text before or after the object is unreadable', () => {
  assert.deepEqual(parseVerdict('Looks good. {"verdict":"pass","reasons":[]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":"pass","reasons":[]} done'), UNREADABLE);
  assert.deepEqual(parseVerdict('```json\n{"verdict":"pass","reasons":[]}\n```\nok'), UNREADABLE);
  assert.deepEqual(parseVerdict('ok\n```json\n{"verdict":"pass","reasons":[]}\n```'), UNREADABLE);
});

test('strict verdict - text that is not JSON is unreadable', () => {
  assert.deepEqual(parseVerdict('pass'), UNREADABLE);
  assert.deepEqual(parseVerdict(''), UNREADABLE);
  assert.deepEqual(parseVerdict('```json\n```'), UNREADABLE);
  assert.deepEqual(parseVerdict('```json\n{"verdict":"pass","reasons":[]}'), UNREADABLE);
});

test('strict verdict - two objects or a list are unreadable', () => {
  assert.deepEqual(parseVerdict('{"verdict":"pass","reasons":[]}{"verdict":"pass","reasons":[]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('[{"verdict":"pass","reasons":[]}]'), UNREADABLE);
  assert.deepEqual(parseVerdict('```json\n{"verdict":"pass","reasons":[]}\n{"verdict":"pass","reasons":[]}\n```'), UNREADABLE);
});

test('strict verdict - a field too many or too few is unreadable', () => {
  assert.deepEqual(parseVerdict('{"verdict":"pass"}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"reasons":[]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":"pass","reasons":[],"extra":1}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{}'), UNREADABLE);
});

test('strict verdict - another value for verdict is unreadable', () => {
  assert.deepEqual(parseVerdict('{"verdict":"PASS","reasons":[]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":true,"reasons":[]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":"maybe","reasons":[]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":null,"reasons":[]}'), UNREADABLE);
});

test('strict verdict - a reason that is not a string is unreadable', () => {
  assert.deepEqual(parseVerdict('{"verdict":"fail","reasons":[1]}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":"fail","reasons":"no"}'), UNREADABLE);
  assert.deepEqual(parseVerdict('{"verdict":"fail","reasons":[null]}'), UNREADABLE);
});

test('strict verdict - an input that is not a string is unreadable', () => {
  assert.deepEqual(parseVerdict(undefined as unknown as string), UNREADABLE);
  assert.deepEqual(parseVerdict(null as unknown as string), UNREADABLE);
  assert.deepEqual(parseVerdict(42 as unknown as string), UNREADABLE);
  assert.deepEqual(parseVerdict({ verdict: 'pass', reasons: [] } as unknown as string), UNREADABLE);
});

test('foreign pin - a pin for an id that was not asked for is dropped', () => {
  const reply = '```json\n[{"id":"a","find":"x","replace":"y"},{"id":"zzz","find":"x","replace":"y"}]\n```';
  assert.deepEqual(parsePins(reply, ['a']), [{ id: 'a', find: 'x', replace: 'y' }]);
  assert.deepEqual(parsePins(reply, []), []);
});

test('foreign pin - a second pin for an id that already has one is dropped', () => {
  const reply = '[{"id":"a","find":"x","replace":"y"},{"id":"a","find":"p","replace":"q"}]';
  assert.deepEqual(parsePins(reply, ['a']), [{ id: 'a', find: 'x', replace: 'y' }]);
});

test('unsafe pin - an empty find or replace is dropped', () => {
  const reply = '[{"id":"a","find":"","replace":"y"},{"id":"a","find":"x","replace":""}]';
  assert.deepEqual(parsePins(reply, ['a']), []);
});

test('unsafe pin - a find or replace with a line break is dropped', () => {
  const reply = JSON.stringify([
    { id: 'a', find: 'x\ny', replace: 'z' },
    { id: 'a', find: 'x', replace: 'z\r' },
    { id: 'a', find: 'x\r\ny', replace: 'z' },
  ]);
  assert.deepEqual(parsePins(reply, ['a']), []);
});

test('unsafe pin - a find equal to its replace is dropped', () => {
  assert.deepEqual(parsePins('[{"id":"a","find":"x","replace":"x"}]', ['a']), []);
});

test('unsafe pin - a dropped pin does not block a later valid pin for the same id', () => {
  const reply = '[{"id":"a","find":"x","replace":"x"},{"id":"a","find":"p","replace":"q"}]';
  assert.deepEqual(parsePins(reply, ['a']), [{ id: 'a', find: 'p', replace: 'q' }]);
});

test('unsafe pin - an item without string fields is dropped and the rest keep their order', () => {
  const reply = '[{"id":"b","find":1,"replace":"y"},{"id":"a","find":"x","replace":"y","note":"z"},{"id":"b","find":"m","replace":"n"}]';
  assert.deepEqual(parsePins(reply, ['a', 'b']), [
    { id: 'a', find: 'x', replace: 'y' },
    { id: 'b', find: 'm', replace: 'n' },
  ]);
});

test('pins - the last fenced array wins, and a reply with no array is no pins', () => {
  const reply = '```json\n[{"id":"a","find":"x","replace":"y"}]\n```\nand\n```json\n[{"id":"a","find":"p","replace":"q"}]\n```';
  assert.deepEqual(parsePins(reply, ['a']), [{ id: 'a', find: 'p', replace: 'q' }]);
  assert.deepEqual(parsePins('no pins here', ['a']), []);
  assert.deepEqual(parsePins('', ['a']), []);
});

test('pins - a reply with no fence is read whole as an array', () => {
  assert.deepEqual(parsePins('  [{"id":"a","find":"x","replace":"y"}]  ', ['a']), [{ id: 'a', find: 'x', replace: 'y' }]);
});

test('pins - CRLF line ends and fence lines with trailing spaces are read', () => {
  const fenced = 'Pins:\r\n```json  \r\n[{"id":"a","find":"x","replace":"y"}]\r\n```  \r\n';
  assert.deepEqual(parsePins(fenced, ['a']), [{ id: 'a', find: 'x', replace: 'y' }]);
  assert.deepEqual(parsePins('[{"id":"a","find":"p","replace":"q"}]\r\n', ['a']), [{ id: 'a', find: 'p', replace: 'q' }]);
});

test('pins - non-string input gives no pins and does not throw', () => {
  assert.deepEqual(parsePins(undefined as unknown as string, ['a']), []);
  assert.deepEqual(parsePins('[]', undefined as unknown as string[]), []);
});
