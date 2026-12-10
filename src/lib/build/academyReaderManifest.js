// Emit the actual client compilation's files. Chunk IDs or filenames copied
// from another deployment cannot hydrate an offline page after a release.

/** The Course 2 unit reader page, saved for offline study unit by unit. */
const COURSE2_UNIT_ENTRY = 'pages/hub/training/academy/course-2/[unitId]';

const ACADEMY_ISSUER = /[/\\](?:training[/\\]academy|content[/\\]academy|lib[/\\]academy)[/\\]/;

// The shared global header's menu and its Academy settings are deferred
// chunks loaded by the header, not by Academy code. A downloaded chapter must
// carry them too, or the menu (and with it the course language and course
// settings) cannot open after a cold offline reopen. Each link is the file
// that imports the chunk and the import it makes.
const HEADER_SETTINGS_CHAIN = Object.freeze([
  Object.freeze({ issuer: /[/\\]components[/\\]ui[/\\]UniversalHeader\.js$/, request: /(?:^|\/)ApprovedHeaderSurface(?:\.jsx)?$/ }),
  Object.freeze({ issuer: /[/\\]components[/\\]ui[/\\]UniversalHeader\.js$/, request: /(?:^|\/)HamburgerMenu(?:\.jsx)?$/ }),
  Object.freeze({ issuer: /[/\\]components[/\\]ui[/\\]HamburgerMenu\.jsx$/, request: /(?:^|\/)training\/academy\/AcademyHeaderSettings(?:\.jsx)?$/, settings: true }),
]);

function originIssuer(origin) {
  return origin?.module?.resource || origin?.module?.rootModule?.resource || '';
}

/** A chunk group loaded by Academy code itself (reader components, lesson content, preferences). */
function isAcademyOrigin(origin) {
  return ACADEMY_ISSUER.test(originIssuer(origin));
}

/** The header link this deferred import is, if any (see HEADER_SETTINGS_CHAIN). */
function headerSettingsLink(origin) {
  const issuer = originIssuer(origin);
  const request = String(origin?.request || '');
  return HEADER_SETTINGS_CHAIN.find(link => link.issuer.test(issuer) && link.request.test(request)) || null;
}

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
        const headerSettings = new Set();
        const add = (entries, extra) => {
          for (const file of entries) {
            if (!/\.(?:js|css)$/.test(file) || !file.startsWith('static/')) continue;
            files.add('/_next/' + file);
            if (extra) extra.add('/_next/' + file);
          }
        };
        for (const name of ['pages/_app', 'pages/hub/training/academy', 'pages/hub/training/academy/[phaseId]/[courseId]']) {
          const point = compilation.entrypoints.get(name);
          if (!point) throw new Error('Missing Academy offline entrypoint: ' + name);
          add(point.getFiles());
        }
        // The Course 2 unit reader is saved one unit at a time. Its page entry
        // is listed on its own as well, so a saved unit can prove it carries
        // the page that opens it; a build without it is not offline-ready.
        const course2Unit = new Set();
        const course2Point = compilation.entrypoints.get(COURSE2_UNIT_ENTRY);
        if (!course2Point) throw new Error('Missing Academy offline entrypoint: ' + COURSE2_UNIT_ENTRY);
        add(course2Point.getFiles(), course2Unit);
        if (![...course2Unit].some(file => file.endsWith('.js'))) throw new Error('Missing Academy offline Course 2 unit page chunk');
        // A chunk group also lists the shared vendor chunks needed before
        // these deferred reader components (chips, preferences, lesson content).
        let settingsMenuFound = false;
        for (const group of compilation.chunkGroups) {
          const links = group.origins.map(headerSettingsLink).filter(Boolean);
          const academy = group.origins.some(isAcademyOrigin);
          if (!links.length && !academy) continue;
          if (links.some(link => link.settings)) settingsMenuFound = true;
          for (const chunk of group.chunks) add(chunk.files, links.length ? headerSettings : null);
        }
        if (!settingsMenuFound) throw new Error('Missing Academy offline header settings menu chunk');
        const payload = JSON.stringify({
          buildId: this.buildId,
          assets: [...files].sort(),
          headerSettings: [...headerSettings].sort(),
          course2Unit: [...course2Unit].sort(),
        });
        compilation.emitAsset('static/' + this.buildId + '/academy-reader-manifest.json', new sources.RawSource(payload));
      });
    });
  }
}
AcademyReaderManifest.isAcademyOrigin = isAcademyOrigin;
AcademyReaderManifest.headerSettingsLink = headerSettingsLink;
AcademyReaderManifest.HEADER_SETTINGS_CHAIN = HEADER_SETTINGS_CHAIN;
AcademyReaderManifest.COURSE2_UNIT_ENTRY = COURSE2_UNIT_ENTRY;
module.exports = AcademyReaderManifest;
