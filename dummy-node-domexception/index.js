// Node.js 18+ provides native DOMException on globalThis.
// This mock is used as an override to eliminate the deprecated node-domexception warning.

module.exports = globalThis.DOMException || class DOMException extends Error {
  constructor(message, name) {
    super(message);
    this.name = name || 'DOMException';
  }
};
