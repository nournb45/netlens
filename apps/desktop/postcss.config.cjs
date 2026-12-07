// Configuration PostCSS en CommonJS (.cjs) : le paquet @netlens/desktop
// n'est volontairement PAS en "type": "module", car un script preload
// Electron exécuté en bac à sable (sandbox: true) doit être en CommonJS.
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {}
  }
}
