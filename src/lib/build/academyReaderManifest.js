// Emit the actual client compilation's files. Chunk IDs or filenames copied
// from another deployment cannot hydrate an offline page after a release.
class AcademyReaderManifest {
  constructor(buildId) { this.buildId = buildId; }
  apply(compiler) {
    compiler.hooks.thisCompilation.tap('AcademyReaderManifest', compilation => {
      const { Compilation, sources } = compiler.webpack;
      compilation.hooks.processAssets.tap({
        name: 'AcademyReaderManifest',
        stage: Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE,
      }, () => {
        const files = new Set();
        const add = entries => {
          for (const file of entries) if (/\.(?:js|css)$/.test(file) && file.startsWith('static/')) files.add('/_next/' + file);
        };
        for (const name of ['pages/_app', 'pages/hub/training/academy', 'pages/hub/training/academy/[phaseId]/[courseId]']) {
          const point = compilation.entrypoints.get(name);
          if (!point) throw new Error('Missing Academy offline entrypoint: ' + name);
          add(point.getFiles());
        }
        // A chunk group also lists the shared vendor chunks needed before
        // these deferred reader components (chips, preferences, lesson content).
        for (const group of compilation.chunkGroups) {
          if (!group.origins.some(origin => {
            const issuer = origin.module?.resource || origin.module?.rootModule?.resource || '';
            return /[/\\](?:training[/\\]academy|content[/\\]academy|lib[/\\]academy)[/\\]/.test(issuer);
          })) continue;
          for (const chunk of group.chunks) add(chunk.files);
        }
        const payload = JSON.stringify({ buildId: this.buildId, assets: [...files].sort() });
        compilation.emitAsset('static/' + this.buildId + '/academy-reader-manifest.json', new sources.RawSource(payload));
      });
    });
  }
}
module.exports = AcademyReaderManifest;
