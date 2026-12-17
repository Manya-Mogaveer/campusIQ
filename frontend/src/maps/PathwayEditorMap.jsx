import React from 'react';
import {
  MapContainer,
  CircleMarker,
  Polyline,
  Popup,
  TileLayer,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const CAMPUS_CENTER = [12.8746, 74.9395];

function MapClickHandler({ onMapClick, enabled }) {
  useMapEvents({
    click(event) {
      if (enabled) {
        onMapClick({ lat: event.latlng.lat, lng: event.latlng.lng });
      }
    },
  });

  return null;
}

export default function PathwayEditorMap({
  nodes,
  edges,
  waypoints,
  startNode,
  endNode,
  selectedEdgeId,
  editorMode,
  pointAction,
  pointDraft,
  onMapClick,
  onNodeSelect,
}) {
  const pointDraftHasCoordinates =
    pointDraft &&
    pointDraft.lat !== '' &&
    pointDraft.lng !== '' &&
    Number.isFinite(Number(pointDraft.lat)) &&
    Number.isFinite(Number(pointDraft.lng));
  const draftCoordinates = [
    ...(startNode ? [[startNode.lat, startNode.lng]] : []),
    ...waypoints.map((point) => [point.lat, point.lng]),
    ...(endNode ? [[endNode.lat, endNode.lng]] : []),
  ];

  return (
    <div className="h-[420px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[520px]">
      <MapContainer
        center={CAMPUS_CENTER}
        zoom={18}
        scrollWheelZoom
        className={`h-full w-full ${
          (editorMode === 'points' && ['add', 'move'].includes(pointAction)) ||
          editorMode !== 'points'
            ? 'cursor-crosshair'
            : ''
        }`}
        style={{ background: '#0f172a' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> World Imagery'
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
        />
        <MapClickHandler
          enabled={editorMode !== 'points' || ['add', 'move'].includes(pointAction)}
          onMapClick={onMapClick}
        />

        {edges.map((edge) => (
          <Polyline
            key={edge.id}
            positions={[
              pointDraft?.id === edge.start_node_id
                && pointDraftHasCoordinates
                ? [pointDraft.lat, pointDraft.lng]
                : edge.start_coords,
              pointDraft?.id === edge.end_node_id
                && pointDraftHasCoordinates
                ? [pointDraft.lat, pointDraft.lng]
                : edge.end_coords,
            ]}
            pathOptions={{
              color: edge.id === selectedEdgeId ? '#a855f7' : edge.is_blocked ? '#ef4444' : '#38bdf8',
              weight: edge.id === selectedEdgeId ? 6 : 3,
              opacity: edge.id === selectedEdgeId ? 1 : 0.8,
              dashArray: edge.is_blocked ? '6 6' : undefined,
              interactive: false,
            }}
          />
        ))}

        {draftCoordinates.length > 1 && (
          <Polyline
            positions={draftCoordinates}
            pathOptions={{ color: '#c084fc', weight: 6, opacity: 0.95, dashArray: '8 6' }}
          />
        )}

        {nodes.map((node) => {
          const position =
            pointDraft?.id === node.id && pointDraftHasCoordinates
              ? [pointDraft.lat, pointDraft.lng]
              : [node.lat, node.lng];
          const color =
            node.id === pointDraft?.id
              ? '#7c3aed'
              : node.id === startNode?.id
                ? '#059669'
                : node.id === endNode?.id
                  ? '#dc2626'
                  : '#475569';

          return (
            <CircleMarker
              key={node.id}
              center={position}
              radius={7}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 1 }}
              bubblingMouseEvents={false}
              eventHandlers={{
                click: () => {
                  if (editorMode === 'points') onNodeSelect(node);
                },
              }}
            >
              <Popup minWidth={150}>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900">
                    {pointDraft?.id === node.id ? pointDraft.name : node.name}
                  </p>
                  <p className="text-[10px] capitalize text-slate-600">
                    {node.node_type.replace(/_/g, ' ')}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNodeSelect(node)}
                    className="mt-1 text-[10px] font-semibold text-blue-700 underline underline-offset-2"
                  >
                    Edit this point
                  </button>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}

        {pointDraft && !pointDraft.id && pointDraftHasCoordinates && (
          <CircleMarker
            center={[pointDraft.lat, pointDraft.lng]}
            radius={9}
            pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }}
            bubblingMouseEvents={false}
          >
            <Popup>{pointDraft.name || 'New point'}</Popup>
          </CircleMarker>
        )}

        {waypoints.map((point, index) => (
          <CircleMarker
            key={`${point.lat}-${point.lng}-${index}`}
            center={[point.lat, point.lng]}
            radius={8}
            pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#7c3aed', fillOpacity: 1 }}
            bubblingMouseEvents={false}
          >
            <Popup>New pathway point {index + 1}</Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
