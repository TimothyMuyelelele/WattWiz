const express = require('express');
const app = require('./backend/server');

if (typeof app !== 'function') {
  throw new Error('WattWiz Express application was not exported correctly.');
}

module.exports = app;
