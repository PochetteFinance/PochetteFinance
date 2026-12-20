// Pages drops directories named node_modules during upload. Metro uses the
// same asset descriptor to generate the public URL and write the export file.
module.exports = asset => ({
  ...asset,
  httpServerLocation: asset.httpServerLocation.replace(/\/node_modules(?=\/|$)/g, '/dependencies'),
});
