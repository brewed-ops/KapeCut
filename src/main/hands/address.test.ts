import { expect, test } from 'vitest'
import { addressesIn, isPublic, publicLookup, sameAddress, webAddress } from './address'

test.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '64:ff9b::808:808', '::ffff:8.8.8.8'])('%s is public', (ip) => expect(isPublic(ip)).toBe(true))
test.each([
  '127.0.0.1', '127.9.9.9', '0.0.0.0', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '100.100.100.200', '168.63.129.16', '198.18.0.1', '224.0.0.1', '255.255.255.255',
  '::', '::1', '::127.0.0.1', 'fe80::1', 'fe80::1%en0', 'fd00:ec2::254', 'fc00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254', '64:ff9b::7f00:1', '64:ff9b::a9fe:a9fe', '2002:7f00:1::', '2001:0:7f00:1::', '2001:db8::1', 'localhost', '',
])('%s is not', (ip) => expect(isPublic(ip)).toBe(false))
test('a name that leads to this computer is closed, asked for in either way', async () => {
  for (const all of [true, false]) expect(await new Promise((done) => publicLookup('localhost', { all }, (e) => done((e as NodeJS.ErrnoException).code)))).toBe('ECLOSED')
})
test('only web pages, without a name and password', () => {
  for (const bad of ['file:///etc/passwd', 'ftp://a.com', 'javascript:alert(1)', 'data:text/html,x', 'kapecut://app/index.html', 'view-source:https://a.com', 'https://me:pw@a.com', 'a.com', '', null, `https://a.com/${'x'.repeat(5000)}`]) expect(webAddress(bad), String(bad)).toBeNull()
  // However a number is written, it is read as what it is
  for (const odd of ['http://0x7f.1/', 'http://2130706433/', 'http://0177.0.0.1/', 'http://127.1/']) expect(isPublic(webAddress(odd)!.hostname)).toBe(false)
})
test('the addresses a person wrote, however they wrote them', () => {
  const found = addressesIn('Look at coffee.example, https://www.coffee.example/about/?a=1#team. And (http://shop.coffee.example:8080/x)! Not me@ or 3.5 s')
  expect(found.map(sameAddress)).toEqual(['coffee.example', 'coffee.example/about?a=1', 'shop.coffee.example:8080/x'])
  expect(sameAddress(new URL('https://coffee.example/about#x'))).toBe(sameAddress(new URL('http://www.coffee.example/about/')))
})
