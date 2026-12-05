'use strict'

const { test } = require('node:test')
const AjvCompiler = require('../index')

const externalSchemas = {}
const formatSchema = (format) => ({ schema: { type: 'string', format } })

test('pool - different plugins get different ajv instances', t => {
  const factory = AjvCompiler()
  const pluginA = (ajv) => ajv.addFormat('fmt', (v) => v === 'a')
  const pluginB = (ajv) => ajv.addFormat('fmt', (v) => v === 'b')

  const compilerA = factory(externalSchemas, { customOptions: {}, plugins: [pluginA] })
  const compilerB = factory(externalSchemas, { customOptions: {}, plugins: [pluginB] })

  t.assert.notStrictEqual(compilerA, compilerB)
  t.assert.strictEqual(compilerA(formatSchema('fmt'))('a'), true)
  t.assert.strictEqual(compilerB(formatSchema('fmt'))('b'), true)
  t.assert.strictEqual(compilerB(formatSchema('fmt'))('a'), false)
})

test('pool - plugins options are part of the key', t => {
  const factory = AjvCompiler()
  const plugin = (ajv, opts) => ajv.addFormat('fmt', (v) => v === opts.value)

  const compilerA = factory(externalSchemas, { customOptions: {}, plugins: [[plugin, { value: 'a' }]] })
  const compilerB = factory(externalSchemas, { customOptions: {}, plugins: [[plugin, { value: 'b' }]] })
  const compilerA2 = factory(externalSchemas, { customOptions: {}, plugins: [[plugin, { value: 'a' }]] })

  t.assert.notStrictEqual(compilerA, compilerB)
  t.assert.strictEqual(compilerA, compilerA2, 'same plugin with equal options shares the instance')
  t.assert.strictEqual(compilerB(formatSchema('fmt'))('b'), true)
})

test('pool - default options and plugins get different ajv instances', t => {
  const factory = AjvCompiler()
  const plugin = (ajv) => ajv.addFormat('fmt', () => true)

  const compilerDefault = factory(externalSchemas, { customOptions: {}, plugins: [] })
  const compilerPlugin = factory(externalSchemas, { customOptions: {}, plugins: [plugin] })

  t.assert.notStrictEqual(compilerDefault, compilerPlugin)
  t.assert.strictEqual(compilerPlugin(formatSchema('fmt'))('x'), true)
})

test('pool - different onCreate get different ajv instances', t => {
  const factory = AjvCompiler()
  const onCreateA = (ajv) => ajv.addFormat('fmt', (v) => v === 'a')
  const onCreateB = (ajv) => ajv.addFormat('fmt', (v) => v === 'b')

  const compilerA = factory(externalSchemas, { customOptions: {}, onCreate: onCreateA })
  const compilerB = factory(externalSchemas, { customOptions: {}, onCreate: onCreateB })
  const compilerNone = factory(externalSchemas, { customOptions: {} })

  t.assert.notStrictEqual(compilerA, compilerB)
  t.assert.notStrictEqual(compilerA, compilerNone)
  t.assert.strictEqual(compilerB(formatSchema('fmt'))('b'), true)
})

test('pool - the same plugins and onCreate references share the ajv instance', t => {
  const factory = AjvCompiler()
  const plugin = (ajv) => ajv.addFormat('fmt', () => true)
  const onCreate = () => {}

  const compiler1 = factory(externalSchemas, { customOptions: {}, plugins: [plugin], onCreate })
  const compiler2 = factory(externalSchemas, { customOptions: {}, plugins: [plugin], onCreate })

  t.assert.strictEqual(compiler1, compiler2)
})

test('pool - mode is part of the key', t => {
  const factory = AjvCompiler()

  const compilerDefault = factory(externalSchemas, { customOptions: {} })
  const compilerJtd = factory(externalSchemas, { mode: 'JTD', customOptions: {} })

  t.assert.notStrictEqual(compilerDefault, compilerJtd)
  t.assert.strictEqual(compilerJtd({ schema: { properties: { a: { type: 'string' } } } })({ a: 'x' }), true)
})

test('pool - RegExp values in customOptions are part of the key', t => {
  const factory = AjvCompiler()

  const compilerA = factory(externalSchemas, { customOptions: { formats: { fmt: /^a$/ } } })
  const compilerB = factory(externalSchemas, { customOptions: { formats: { fmt: /^b$/ } } })
  const compilerA2 = factory(externalSchemas, { customOptions: { formats: { fmt: /^a$/ } } })
  const compilerAi = factory(externalSchemas, { customOptions: { formats: { fmt: /^a$/i } } })

  t.assert.notStrictEqual(compilerA, compilerB)
  t.assert.strictEqual(compilerA, compilerA2, 'equal RegExp shares the instance')
  t.assert.notStrictEqual(compilerA, compilerAi, 'RegExp flags are part of the key')
  t.assert.strictEqual(compilerB(formatSchema('fmt'))('b'), true)
})

test('pool - function values in customOptions are part of the key', t => {
  const factory = AjvCompiler()

  const compilerA = factory(externalSchemas, { customOptions: { formats: { fmt: (v) => v === 'a' } } })
  const compilerB = factory(externalSchemas, { customOptions: { formats: { fmt: (v) => v === 'b' } } })

  t.assert.notStrictEqual(compilerA, compilerB)
  t.assert.strictEqual(compilerB(formatSchema('fmt'))('b'), true)
})

test('pool - class instances in customOptions are identified by reference', t => {
  const factory = AjvCompiler()
  class Marker {
    constructor (value) { this.value = value }
  }
  // JSON.stringify would turn both instances into the same string
  const markerA = new Marker('a')
  const markerB = new Marker('a')

  const compilerA = factory(externalSchemas, { customOptions: { marker: markerA } })
  const compilerA2 = factory(externalSchemas, { customOptions: { marker: markerA } })
  const compilerB = factory(externalSchemas, { customOptions: { marker: markerB } })

  t.assert.strictEqual(compilerA, compilerA2, 'the same instance shares the ajv instance')
  t.assert.notStrictEqual(compilerA, compilerB)
})

test('pool - null prototype objects are compared by value', t => {
  const factory = AjvCompiler()

  const compilerNullProto = factory(externalSchemas, { customOptions: Object.assign(Object.create(null), { strict: false }) })
  const compilerPlain = factory(externalSchemas, { customOptions: { strict: false } })

  t.assert.strictEqual(compilerNullProto, compilerPlain)
})

test('pool - not serializable options are not cached', t => {
  const factory = AjvCompiler()
  const opts = { value: 'a' }
  opts.self = opts
  const plugin = (ajv) => ajv.addFormat('fmt', () => true)

  const compiler1 = factory(externalSchemas, { customOptions: {}, plugins: [[plugin, opts]] })
  const compiler2 = factory(externalSchemas, { customOptions: {}, plugins: [[plugin, opts]] })

  t.assert.notStrictEqual(compiler1, compiler2)
  t.assert.strictEqual(compiler1(formatSchema('fmt'))('x'), true)
})

test('pool - not serializable serializer options are not cached', t => {
  const factory = AjvCompiler({ jtdSerializer: true })
  const serializerOpts = {}
  serializerOpts.self = serializerOpts

  const serializer1 = factory({}, serializerOpts)
  const serializer2 = factory({}, serializerOpts)

  t.assert.notStrictEqual(serializer1, serializer2)
  t.assert.strictEqual(serializer1({ schema: { properties: { a: { type: 'string' } } } })({ a: 'x' }), '{"a":"x"}')
})

test('pool - long keys are hashed and still share equal configurations', t => {
  const factory = AjvCompiler()
  const buildExternals = (description) => ({
    big: { $id: 'big', type: 'string', description }
  })
  const longText = 'x'.repeat(2048)

  const compiler1 = factory(buildExternals(longText), { customOptions: {} })
  const compiler2 = factory(buildExternals(longText), { customOptions: {} })
  const compiler3 = factory(buildExternals(longText + 'y'), { customOptions: {} })

  t.assert.strictEqual(compiler1, compiler2, 'equal external schemas share the instance')
  t.assert.notStrictEqual(compiler1, compiler3, 'different external schemas get a new instance')
  t.assert.strictEqual(compiler1({ schema: { $ref: 'big#' } })('a string'), true)
})
