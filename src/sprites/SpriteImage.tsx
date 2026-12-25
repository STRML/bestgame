import { useState, type CSSProperties } from 'react';
import { paintedSpriteUrl } from './paintedSprites';
import { spriteUrl, type Sprite } from './spriteAtlas';

interface Props {
  sprite: Sprite;
  /** CSS pixel box; ignored by layout when `fill` is set. */
  size: number;
  /** Lets queued construction pulse; still mode passes false. */
  animate?: boolean;
  /** Stretch to the parent width (diorama plots). */
  fill?: boolean;
  className?: string;
}

function spriteState(sprite: Sprite) {
  switch (sprite.kind) {
    case 'building': return sprite.level === 0 ? 'unbuilt' : sprite.queued ? 'queued' : 'built';
    case 'settlement': return sprite.ghost ? 'ghost' : 'live';
    default: return undefined;
  }
}

export function SpriteImage({ sprite, size, animate = false, fill = false, className = '' }: Props) {
  const painted = paintedSpriteUrl(sprite);
  const [failed, setFailed] = useState<string | null>(null);
  const fallback = failed === painted ? spriteUrl(sprite) : null;
  const src = fallback ?? painted;
  const style: CSSProperties = {
    imageRendering: fallback ? 'pixelated' : 'auto',
    ...(fill ? { width: '100%', height: 'auto' } : null),
    ...(sprite.kind === 'unit' && sprite.color ? { borderColor: sprite.color } : null),
  };
  return (
    <img
      src={src}
      data-sprite={sprite.kind}
      data-state={spriteState(sprite)}
      data-animate={animate || undefined}
      width={size} height={size}
      alt="" draggable={false} decoding="async"
      className={`painted-sprite shrink-0 select-none ${className}`}
      style={style}
      onError={() => { if (!fallback) setFailed(painted); }}
    />
  );
}
