module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
    [require.resolve('./scripts/matte-silver.cjs')]: {},
  },
}
