"""Path policy for secondary textures/materials requested by mesh loaders."""
from pathlib import Path, PureWindowsPath

from trimesh.resolvers import FilePathResolver

from services.file_access import ProtectedPathError, require_allowed_path


class ProtectedFileResolver(FilePathResolver):
    def __init__(self, source):
        super().__init__(str(require_allowed_path(source)))

    def _resource(self, name: str) -> Path:
        reference = str(name).strip()
        relative = Path(reference)
        if (relative.is_absolute() or PureWindowsPath(reference).anchor or "\\" in reference
                or ":" in reference or ".." in relative.parts or "\0" in reference):
            raise ProtectedPathError("Mesh resources must be relative to the mesh folder")
        parent = Path(self.parent).resolve()
        candidate = parent
        for part in relative.parts:
            candidate /= part
            if candidate.is_symlink():
                raise ProtectedPathError("Mesh resources cannot use symbolic links")
        candidate = require_allowed_path(candidate)
        try:
            candidate.resolve().relative_to(parent)
        except ValueError as exc:
            raise ProtectedPathError("Mesh resource is outside its folder") from exc
        return candidate

    def get(self, name):
        return self._resource(name).read_bytes()

    def namespaced(self, namespace):
        directory = self._resource(namespace)
        if not directory.is_dir():
            raise NotADirectoryError("Mesh resource folder is missing")
        return ProtectedFileResolver(directory)

    def write(self, name, data):
        raise ValueError("Mesh input resources are read-only")

    def keys(self):
        # Loaders may ask whether a named resource is present; avoid recursively
        # listing a directory that could contain protected storage.
        return ()

    def __contains__(self, name):
        try:
            return self._resource(name).is_file()
        except (ProtectedPathError, OSError, RuntimeError):
            return False
