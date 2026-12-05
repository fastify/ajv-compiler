'use strict'

const { createHash } = require('node:crypto')

const AjvReference = Symbol.for('fastify.ajv-compiler.reference')
// Pool keys longer than this are stored as a hash, so the pool doesn't keep
// a copy of all the external schemas in memory for every Ajv instance
const MAX_POOL_KEY_LENGTH = 1024
const ValidatorCompiler = require('./lib/validator-compiler')
const SerializerCompiler = require('./lib/serializer-compiler')

function AjvCompiler (opts) {
  const validatorPool = new Map()
  const serializerPool = new Map()
  const getPoolKey = buildPoolKeyGenerator()

  if (opts && opts.jtdSerializer === true) {
    return function buildSerializerFromPool (externalSchemas, serializerOpts) {
      const uniqueAjvKey = getPoolKey({}, serializerOpts)
      if (uniqueAjvKey !== undefined && serializerPool.has(uniqueAjvKey)) {
        return serializerPool.get(uniqueAjvKey)
      }

      const compiler = new SerializerCompiler(externalSchemas, serializerOpts)
      const ret = compiler.buildSerializerFunction.bind(compiler)
      if (uniqueAjvKey !== undefined) {
        serializerPool.set(uniqueAjvKey, ret)
      }

      return ret
    }
  }

  return function buildCompilerFromPool (externalSchemas, options) {
    // Every option that changes how the Ajv instance is built must be part of the key
    const uniqueAjvKey = getPoolKey(externalSchemas, {
      mode: options.mode,
      customOptions: options.customOptions,
      plugins: options.plugins,
      onCreate: options.onCreate
    })
    if (uniqueAjvKey !== undefined && validatorPool.has(uniqueAjvKey)) {
      return validatorPool.get(uniqueAjvKey)
    }

    const compiler = new ValidatorCompiler(externalSchemas, options)
    const ret = compiler.buildValidatorFunction.bind(compiler)
    if (uniqueAjvKey !== undefined) {
      validatorPool.set(uniqueAjvKey, ret)
    }

    if (options.customOptions.code !== undefined) {
      ret[AjvReference] = compiler
    }

    return ret
  }
}

/**
 * Builds the function that computes the pool key of an Ajv instance.
 * JSON.stringify drops functions and turns RegExp and class instances into `{}`,
 * so two different configurations could share the same key. Instead:
 * - a function or a non-plain object is identified by reference;
 * - a RegExp is identified by its source and flags.
 * Keys longer than MAX_POOL_KEY_LENGTH are replaced by their sha256 digest.
 * @returns {function} (externalSchemas, options) => string | undefined.
 * It returns undefined when the options can't be serialized (e.g. circular references):
 * in that case the Ajv instance must not be cached.
 */
function buildPoolKeyGenerator () {
  const referenceIds = new WeakMap()
  let lastReferenceId = 0

  function referenceId (value) {
    let id = referenceIds.get(value)
    if (id === undefined) {
      id = ++lastReferenceId
      referenceIds.set(value, id)
    }
    return id
  }

  function replacer (key, value) {
    if (typeof value === 'function') {
      return `\u0000ref:${referenceId(value)}`
    }
    if (value instanceof RegExp) {
      return `\u0000regexp:${value}`
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const proto = Object.getPrototypeOf(value)
      if (proto !== Object.prototype && proto !== null) {
        return `\u0000ref:${referenceId(value)}`
      }
    }
    return value
  }

  return function getPoolKey (externalSchemas, options) {
    try {
      const externals = JSON.stringify(externalSchemas)
      const ajvConfig = JSON.stringify(options, replacer)
      const key = `${externals}${ajvConfig}`
      // A base64 digest never starts with `{` like a JSON key, so the two can't collide
      return key.length > MAX_POOL_KEY_LENGTH
        ? createHash('sha256').update(key).digest('base64')
        : key
    } catch {
      return undefined
    }
  }
}
module.exports = AjvCompiler
module.exports.default = AjvCompiler
module.exports.AjvCompiler = AjvCompiler
module.exports.AjvReference = AjvReference
module.exports.StandaloneValidator = require('./standalone')
