export function indexAnalysisNodes(
  nodes: unknown[],
  toNodeKey: (nodeId: string | number | null, index: number) => string
) {
  const nodeTypeCounts: Record<string, number> = {};
  const idToKey = new Map<string, string>();
  const nodeInfos = nodes.map((node, index) => {
    const asNode = node as { id?: unknown; type?: unknown; title?: unknown };
    const nodeId = typeof asNode.id === "string" || typeof asNode.id === "number" ? asNode.id : null;
    const key = toNodeKey(nodeId, index);
    const type = String(asNode.type ?? "").trim();
    const title = String(asNode.title ?? "").trim();
    const typeKey = type || "unknown";
    nodeTypeCounts[typeKey] = (nodeTypeCounts[typeKey] ?? 0) + 1;
    if (nodeId !== null) {
      idToKey.set(String(nodeId), key);
    }
    return { key, type, title };
  });

  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();

  for (const node of nodeInfos) {
    incoming.set(node.key, 0);
    outgoing.set(node.key, 0);
    adjacency.set(node.key, new Set<string>());
  }
  return { nodeInfos, nodeTypeCounts, idToKey, incoming, outgoing, adjacency };
}

type AnalysisNodeIndex = ReturnType<typeof indexAnalysisNodes>;

export function indexAnalysisLinks(
  linkEntries: unknown[],
  { idToKey, incoming, outgoing, adjacency }: AnalysisNodeIndex,
  extractLinkEndpoints: (entry: unknown) => { fromId: string | number | null; toId: string | number | null } | null
): { validLinkCount: number; invalidLinkCount: number } {
  let validLinkCount = 0;
  let invalidLinkCount = 0;

  for (const entry of linkEntries) {
    const endpoints = extractLinkEndpoints(entry);
    if (!endpoints) {
      invalidLinkCount += 1;
      continue;
    }

    const fromKey = endpoints.fromId !== null ? idToKey.get(String(endpoints.fromId)) ?? null : null;
    const toKey = endpoints.toId !== null ? idToKey.get(String(endpoints.toId)) ?? null : null;
    if (!fromKey || !toKey) {
      invalidLinkCount += 1;
      continue;
    }

    validLinkCount += 1;
    outgoing.set(fromKey, (outgoing.get(fromKey) ?? 0) + 1);
    incoming.set(toKey, (incoming.get(toKey) ?? 0) + 1);
    adjacency.get(fromKey)?.add(toKey);
  }
  return { validLinkCount, invalidLinkCount };
}

export function countAnalysisNodeRoles({ nodeInfos, incoming, outgoing }: AnalysisNodeIndex): {
  sourceNodeCount: number;
  sinkNodeCount: number;
  isolatedNodeCount: number;
} {
  let sourceNodeCount = 0;
  let sinkNodeCount = 0;
  let isolatedNodeCount = 0;

  for (const node of nodeInfos) {
    const inCount = incoming.get(node.key) ?? 0;
    const outCount = outgoing.get(node.key) ?? 0;
    const lowerType = node.type.toLowerCase();
    const lowerTitle = node.title.toLowerCase();
    const sourceHint = lowerType.includes("source") || lowerTitle.includes("source");
    const sinkHint = lowerType.includes("sink") || lowerTitle.includes("sink");

    if (sourceHint || inCount === 0) {
      sourceNodeCount += 1;
    }
    if (sinkHint || outCount === 0) {
      sinkNodeCount += 1;
    }
    if (inCount === 0 && outCount === 0) {
      isolatedNodeCount += 1;
    }
  }
  return { sourceNodeCount, sinkNodeCount, isolatedNodeCount };
}

export function countUnreachableAnalysisNodes({ nodeInfos, incoming, adjacency }: AnalysisNodeIndex): number {
  const traversalStarts = nodeInfos.filter((node) => (incoming.get(node.key) ?? 0) === 0).map((node) => node.key);
  if (!traversalStarts.length && nodeInfos.length > 0) {
    traversalStarts.push(nodeInfos[0].key);
  }

  const visited = new Set<string>();
  const queue = [...traversalStarts];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || visited.has(current)) continue;
    visited.add(current);
    for (const next of adjacency.get(current) ?? []) {
      if (!visited.has(next)) {
        queue.push(next);
      }
    }
  }

  return nodeInfos.filter((node) => !visited.has(node.key)).length;
}
