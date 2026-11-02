import { memo, type MouseEvent as ReactMouseEvent } from 'react';
import { useStore, type MiniMapNodeProps } from '@xyflow/react';
import { getPhotoUrl, personImage } from '../../lib/utils';
import { useTheme } from '../../hooks/useTheme';
import type { Proposal } from '../../lib/types';
import type { PersonNode, PersonNodeData } from './PortraitPersonNode';

const NEUTRAL_STROKE_LIGHT = 'rgba(27, 26, 23, 0.12)';
const NEUTRAL_STROKE_DARK = 'rgba(255, 255, 255, 0.16)';

interface Palette {
  tint: string;
  silhouette: string;
}

function genderPalette(
  gender: PersonNodeData['person']['gender'] | undefined,
  isDark: boolean,
): Palette {
  if (gender === 'female') {
    return isDark
      ? { tint: '#3b2a31', silhouette: '#9c7681' }
      : { tint: '#f4e3e7', silhouette: '#c99aa3' };
  }
  if (gender === 'male') {
    return isDark
      ? { tint: '#25313b', silhouette: '#6c8aa1' }
      : { tint: '#e3edf4', silhouette: '#93aec2' };
  }
  return isDark
    ? { tint: '#352d23', silhouette: '#8a7659' }
    : { tint: '#efe4d3', silhouette: '#b6a081' };
}

export const MiniMapPersonNode = memo(function MiniMapPersonNode({
  id,
  x,
  y,
  width,
  height,
  borderRadius,
  color,
  selected,
  onClick,
}: MiniMapNodeProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const data = useStore(
    (state) =>
      (
        state.nodeLookup.get(id)?.internals.userNode as unknown as
          | PersonNode
          | undefined
      )?.data,
  );

  const handleClick = onClick
    ? (event: ReactMouseEvent) => onClick(event, id)
    : undefined;

  const person = data?.person;

  if (!person) {
    return (
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={borderRadius}
        ry={borderRadius}
        fill={color ?? (isDark ? '#27272a' : '#e4e4e7')}
        shapeRendering="geometricPrecision"
        onClick={handleClick}
      />
    );
  }

  const rejected = Boolean(
    data?.isProposedRejected ||
      person.isProposedRejected ||
      data?.hasRejectedUpdate ||
      person.hasRejectedUpdate,
  );
  const pending = Boolean(data?.hasPendingUpdate || person.hasPendingUpdate);
  const proposedNew = Boolean(data?.isProposedNew || person.isProposedNew);
  const isDraft = Boolean(data?.isDraft || person.isDraft);

  let strokeColor = isDark ? NEUTRAL_STROKE_DARK : NEUTRAL_STROKE_LIGHT;
  let strokeWidth = 1.5;
  let strokeDasharray: string | undefined = undefined;

  if (isDraft) {
    strokeColor = '#c29b62';
    strokeWidth = 2.5;
    strokeDasharray = '8 6';
  } else if (rejected) {
    strokeColor = '#f43f5e';
    strokeWidth = 2.5;
  } else if (selected) {
    strokeColor = '#c29b62';
    strokeWidth = 4;
  } else if (pending) {
    strokeColor = '#10b981';
    strokeWidth = 2.5;
  } else if (proposedNew) {
    strokeColor = '#0ea5e9';
    strokeWidth = 2.5;
  }

  const cardBg = isDark ? '#18181b' : '#ffffff';
  const { tint, silhouette } = genderPalette(person.gender, isDark);
  const barColor = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(27,26,23,0.16)';
  const barColorMuted = isDark
    ? 'rgba(255,255,255,0.13)'
    : 'rgba(27,26,23,0.1)';

  const pad = Math.max(width * 0.028, 2.5);
  const innerW = width - pad * 2;
  const portraitX = pad;
  const portraitY = pad;
  const portraitH = height * 0.65;
  const lowerY = portraitY + portraitH + pad * 1.2;
  const nameBarH = Math.max(height * 0.045, 5);
  const lifeBarH = Math.max(height * 0.035, 4);
  const nameBarW = innerW * 0.66;
  const lifeBarW = innerW * 0.44;

  const cx = width / 2;
  const headR = portraitH * 0.14;
  const headCy = portraitY + portraitH * 0.4;
  const shoulderTop = portraitY + portraitH * 0.62;
  const shoulderW = headR * 2.4;
  const shoulderBottom = portraitY + portraitH * 0.94;

  const resolvePhoto = (): string | null => {
    if (person.photoKey) {
      const url = getPhotoUrl(person.photoKey);
      if (url) return url;
    }
    const prop = (person.pendingProposal as Proposal | undefined);
    if (prop?.changes) {
      const change = prop.changes.find(
        (c) =>
          c.entity === 'person' &&
          (c.action === 'create' || c.action === 'update' || c.entityId === person.id),
      );
      if (change?.payload) {
        const payload =
          typeof change.payload === 'string'
            ? (() => {
                try {
                  const p = JSON.parse(change.payload);
                  return typeof p === 'object' && p !== null ? p : {};
                } catch {
                  return {};
                }
              })()
            : (change.payload as Record<string, unknown>);
        if (typeof payload.photoKey === 'string' && payload.photoKey.trim().length > 0) {
          const url = getPhotoUrl(payload.photoKey.trim());
          if (url) return url;
        }
      }
    }
    return personImage(person);
  };
  const image = resolvePhoto();
  const clipId = `mm-clip-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const dotR = Math.max(width * 0.045, 5);
  const dotCx = width - pad - dotR;
  const dotCy = portraitY + dotR + pad;
  const dotColor = rejected
    ? '#f43f5e'
    : pending
      ? '#10b981'
      : proposedNew
        ? '#0ea5e9'
        : null;

  return (
    <g
      className="lineage-minimap-node"
      onClick={handleClick}
      style={{ cursor: onClick ? 'pointer' : undefined }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect
            x={portraitX}
            y={portraitY}
            width={innerW}
            height={portraitH}
            rx={14}
            ry={14}
          />
        </clipPath>
      </defs>

      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={20}
        ry={20}
        fill={cardBg}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        shapeRendering="geometricPrecision"
      />

      <g transform={`translate(${x}, ${y})`}>
        <rect
          x={portraitX}
          y={portraitY}
          width={innerW}
          height={portraitH}
          rx={14}
          ry={14}
          fill={tint}
          shapeRendering="geometricPrecision"
        />

        <g clipPath={`url(#${clipId})`}>
          {image ? (
            <image
              href={image}
              x={portraitX}
              y={portraitY}
              width={innerW}
              height={portraitH}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
            />
          ) : (
            <>
              <circle
                cx={cx}
                cy={headCy}
                r={headR}
                fill={silhouette}
                shapeRendering="geometricPrecision"
              />
              <path
                d={`M ${cx - shoulderW} ${shoulderBottom} C ${cx - shoulderW} ${shoulderTop}, ${cx - headR * 1.2} ${shoulderTop}, ${cx} ${shoulderTop} C ${cx + headR * 1.2} ${shoulderTop}, ${cx + shoulderW} ${shoulderTop}, ${cx + shoulderW} ${shoulderBottom} Z`}
                fill={silhouette}
                shapeRendering="geometricPrecision"
              />
            </>
          )}
        </g>

        {Boolean(person.deathDate) && (
          <rect
            x={portraitX + 5}
            y={portraitY + 5}
            width={Math.max(innerW * 0.28, 22)}
            height={Math.max(portraitH * 0.06, 6)}
            rx={3}
            ry={3}
            fill={isDark ? 'rgba(0,0,0,0.65)' : 'rgba(27,26,23,0.5)'}
          />
        )}

        <rect
          x={portraitX}
          y={lowerY}
          width={nameBarW}
          height={nameBarH}
          rx={nameBarH / 2}
          ry={nameBarH / 2}
          fill={barColor}
        />
        <rect
          x={portraitX}
          y={lowerY + nameBarH + pad * 0.9}
          width={lifeBarW}
          height={lifeBarH}
          rx={lifeBarH / 2}
          ry={lifeBarH / 2}
          fill={barColorMuted}
        />

        {dotColor && (
          <circle
            cx={dotCx}
            cy={dotCy}
            r={dotR}
            fill={dotColor}
            stroke={cardBg}
            strokeWidth={dotR * 0.45}
            shapeRendering="geometricPrecision"
          />
        )}
      </g>
    </g>
  );
});
