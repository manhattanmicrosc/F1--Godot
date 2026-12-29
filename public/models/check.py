import json
import struct
import sys
from pathlib import Path


def inspect_glb(glb_path: str) -> None:
    path = Path(glb_path)
    if not path.exists():
        print(f"File not found: {path}")
        return

    with path.open("rb") as f:
        magic, version, total_length = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF":
            print("Not a valid .glb file")
            return

        chunk_len, chunk_type = struct.unpack("<I4s", f.read(8))
        if chunk_type != b"JSON":
            print("Missing JSON chunk")
            return

        gltf = json.loads(f.read(chunk_len).decode("utf-8"))

    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    materials = gltf.get("materials", [])

    print(f"File: {path.name} | glTF v{version} | Nodes: {len(nodes)} | Meshes: {len(meshes)} | Materials: {len(materials)}")
    print("-" * 72)

    child_set = {c for n in nodes for c in n.get("children", [])}
    roots = [i for i in range(len(nodes)) if i not in child_set]

    def walk(node_idx: int, depth: int = 0) -> None:
        node = nodes[node_idx]
        indent = "  " * depth
        node_name = node.get("name", f"<unnamed_node_{node_idx}>")
        mesh_idx = node.get("mesh")

        if mesh_idx is not None:
            mesh = meshes[mesh_idx]
            mesh_name = mesh.get("name", f"<unnamed_mesh_{mesh_idx}>")
            prims = mesh.get("primitives", [])
            mat_names = [
                materials[p["material"]].get("name", f"mat_{p['material']}")
                if "material" in p and p["material"] < len(materials)
                else "<no_mat>"
                for p in prims
            ]
            print(
                f"{indent}[Node {node_idx}] {node_name!r} -> Mesh {mesh_idx}: {mesh_name!r} "
                f"(prims: {len(prims)}, mats: {mat_names})"
            )
        else:
            print(f"{indent}[Node {node_idx}] {node_name!r}")

        for child_idx in node.get("children", []):
            walk(child_idx, depth + 1)

    for r in roots:
        walk(r)


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "rb22.glb"
    inspect_glb(target)
