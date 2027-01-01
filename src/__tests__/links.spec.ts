import { expect, it } from 'vitest'
import { splitLinks } from '../links'

it('turns only web addresses into links', () => {
  expect(splitLinks('© BKG (https://a.example/by-2-0), see https://b.example/x.pdf.')).toEqual([
    { text: '© BKG (' },
    { text: 'a.example', url: 'https://a.example/by-2-0' },
    { text: '), see ' },
    { text: 'b.example', url: 'https://b.example/x.pdf' },
    { text: '.' },
  ])
  expect(splitLinks('<b>javascript:alert(1)</b>')).toEqual([{ text: '<b>javascript:alert(1)</b>' }])
})

it.each([
  ['https://a.example/wiki/Georgia_(country)', 'https://a.example/wiki/Georgia_(country)'],
  ['(see https://a.example/wiki/Georgia_(country)).', 'https://a.example/wiki/Georgia_(country)'],
  ['“https://a.example/x?a=1&b=2#c”!', 'https://a.example/x?a=1&b=2#c'],
  ['HTTPS://A.example/x', 'HTTPS://A.example/x'],
  ['line\nhttp://a.example\nline', 'http://a.example'],
])('finds the whole address in %j', (text, url) => {
  expect(splitLinks(text).filter((part) => part.url)).toEqual([{ text: 'a.example', url }])
})

it('leaves alone what only looks like an address, and shows where a link really goes', () => {
  for (const text of ['http://%', 'https://[', 'http:// x', 'https://']) {
    expect(
      splitLinks(text)
        .map((part) => part.text)
        .join(''),
    ).toBe(text)
    expect(splitLinks(text).some((part) => part.url)).toBe(false)
  }
  expect(splitLinks('https://bank.example@evil.example/')[0]!.text).toBe('evil.example')
})

it('copes quickly with text that is made to be slow', () => {
  const start = performance.now()
  for (const part of ['http://', 'http://(', '(', 'http://.', '.']) {
    splitLinks('http://a' + part.repeat(5000 / part.length))
  }
  expect(performance.now() - start).toBeLessThan(500)
})
