const VERSION_PATTERN = /VERSION = '([^']+)'/;

module.exports.readVersion = function (contents) {
  const match = contents.match(VERSION_PATTERN);
  return match ? match[1] : null;
};

module.exports.writeVersion = function (contents, version) {
  return contents.replace(VERSION_PATTERN, `VERSION = '${version}'`);
};
