type Node = { id: string; name?: string; assetRefs?: { primary?: { assetId: string } } };

/** Thumbnails of the images connected into the node. */
export function References({ nodes }: { nodes: Node[] }) {
  if (!nodes.length) return null;
  return (
    <div className="sky:flex sky:flex-wrap sky:gap-1 sky:px-2 sky:pt-1.5">
      {nodes.map((node) => (
        <img
          key={node.id}
          alt={node.name ?? node.id}
          title={node.name ?? node.id}
          width={32}
          height={32}
          className="sky:size-8 sky:rounded-md sky:border sky:border-border sky:object-cover"
          src={`/sky-canvas/api/assets/${encodeURIComponent(node.assetRefs?.primary?.assetId ?? "")}/content`}
        />
      ))}
    </div>
  );
}
