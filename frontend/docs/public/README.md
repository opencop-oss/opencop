# Public frontend documentation

- [Docker builds](DOCKER.md) describes the frontend image build, and adding plugins to a running install.
- [Plugins](plugins/README.md) describes building a plugin in your own repository, and [its dependencies](plugins/dependencies.md).
- [Dependency patches](developer-guide/dependency-patches.md) explains the patch mechanism.
- [Patch descriptions](patches/) explain the checked-in dependency patches.
- [Dependency overrides](../../DEPENDENCY-OVERRIDES.md) records package-version and audit exceptions.
- [Branding assets](../../public/branding/README.md) records asset use and font provenance.

This directory is included unchanged in the public source export. Keep its
content and relative links suitable for both repository layouts. Internal
architecture and plugin guides elsewhere under `docs/` are not part of this
public documentation set.
