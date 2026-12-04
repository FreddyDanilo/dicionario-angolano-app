const fs = require("fs");
const path = require("path");

const ICONS_DIR = path.resolve(
  __dirname,
  "../node_modules/lucide-react-native/dist/esm/icons",
);

/**
 * Converts a PascalCase Lucide export name to its kebab-case icon filename.
 *
 * @param {string} name - Exported icon identifier (e.g. `ChevronRight`).
 * @returns {string} Kebab-case module name (e.g. `chevron-right`).
 */
function toKebabCase(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-zA-Z])([0-9])/g, "$1-$2")
    .toLowerCase();
}

/**
 * Resolves a Lucide icon export name to a valid subpath under `lucide-react-native/icons/`.
 *
 * @param {string} importedName - Symbol name imported from `lucide-react-native`.
 * @returns {string | null} Subpath import specifier or `null` if not a direct icon module.
 */
function resolveIconSubpath(importedName) {
  const kebab = toKebabCase(importedName);
  if (fs.existsSync(path.join(ICONS_DIR, `${kebab}.mjs`))) {
    return `lucide-react-native/icons/${kebab}`;
  }
  if (kebab.endsWith("-icon")) {
    const base = kebab.slice(0, -"-icon".length);
    if (fs.existsSync(path.join(ICONS_DIR, `${base}.mjs`))) {
      return `lucide-react-native/icons/${base}`;
    }
  }
  return null;
}

/**
 * Babel plugin that rewrites barrel imports from `lucide-react-native` into direct
 * per-icon subpath imports (`lucide-react-native/icons/<name>`), cutting ~2.9 MB of
 * unused Hermes bytecode from release and OTA bundles.
 *
 * @param {import("@babel/core")} babel - Babel API object.
 * @returns {import("@babel/core").PluginObj} Babel visitor plugin.
 */
module.exports = function lucideTreeShakePlugin({ types: t }) {
  return {
    name: "lucide-tree-shake",
    visitor: {
      ImportDeclaration(nodePath) {
        if (nodePath.node.source.value !== "lucide-react-native") return;
        if (nodePath.node.importKind === "type") return;

        const replacements = [];
        const remainingSpecifiers = [];

        for (const spec of nodePath.node.specifiers) {
          if (!t.isImportSpecifier(spec) || spec.importKind === "type") {
            remainingSpecifiers.push(spec);
            continue;
          }
          const importedName = t.isIdentifier(spec.imported)
            ? spec.imported.name
            : spec.imported.value;
          const subpath = resolveIconSubpath(importedName);

          if (subpath) {
            replacements.push(
              t.importDeclaration(
                [t.importDefaultSpecifier(t.identifier(spec.local.name))],
                t.stringLiteral(subpath),
              ),
            );
          } else {
            remainingSpecifiers.push(spec);
          }
        }

        if (replacements.length === 0) return;

        if (remainingSpecifiers.length > 0) {
          replacements.push(
            t.importDeclaration(remainingSpecifiers, t.stringLiteral("lucide-react-native")),
          );
        }

        nodePath.replaceWithMultiple(replacements);
      },
    },
  };
};
