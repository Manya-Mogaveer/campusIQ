import React, { useEffect, useState } from 'react';
import { navigationService } from '../services/navigationService';
import { adminService } from '../services/adminService';
import PathwayEditorMap from '../maps/PathwayEditorMap';
import {
  GitFork,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Unlock,
  Accessibility,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Undo2,
  Crosshair,
  Trash2,
} from 'lucide-react';

function distanceBetweenMeters(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(second.lat - first.lat);
  const longitudeDelta = radians(second.lng - first.lng);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(first.lat)) *
      Math.cos(radians(second.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function getEditorErrorMessage(error, fallback) {
  if (error?.status === 404 && error?.message === 'Not Found') {
    return 'The connected backend does not have the pathway editor API deployed yet. Deploy the latest backend, then refresh this page.';
  }
  return error?.message || fallback;
}

export default function ManagePathways() {
  const [edges, setEdges] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [editorMode, setEditorMode] = useState('new');
  const [redrawEdgeId, setRedrawEdgeId] = useState('');
  const [startNodeId, setStartNodeId] = useState('');
  const [endNodeId, setEndNodeId] = useState('');
  const [waypoints, setWaypoints] = useState([]);
  const [pathwayType, setPathwayType] = useState('walkway');
  const [description, setDescription] = useState('');
  const [wheelchairAccessible, setWheelchairAccessible] = useState(true);
  const [hasStairs, setHasStairs] = useState(false);
  const [hasRamp, setHasRamp] = useState(false);
  const [slopeDegrees, setSlopeDegrees] = useState('0');
  const [savingPathway, setSavingPathway] = useState(false);
  const [pointDraft, setPointDraft] = useState(null);
  const [pointAction, setPointAction] = useState('select');
  const [pathEndpointTarget, setPathEndpointTarget] = useState(null);
  const [savingPoint, setSavingPoint] = useState(false);
  const [confirmDeletePoint, setConfirmDeletePoint] = useState(false);
  const [blockReason, setBlockReason] = useState('Maintenance / repair work');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const fetchEdges = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const [edgeData, nodeData] = await Promise.all([
        navigationService.getEdges(),
        navigationService.getNodes(),
      ]);
      setEdges(edgeData || []);
      setNodes(nodeData || []);
    } catch (err) {
      console.error('Failed to load edges:', err);
      setErrorMsg(err.message || 'Failed to load pathway data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEdges();
  }, []);

  const handleOpenBlockModal = (edge) => {
    setSelectedEdge(edge);
    setBlockReason('Pathway maintenance or temporary construction work');
    setBlockModalOpen(true);
  };

  const handleConfirmBlock = async () => {
    if (!selectedEdge) return;
    try {
      setFeedbackMsg('');
      setErrorMsg('');
      await adminService.blockPathway(selectedEdge.id, blockReason);
      setFeedbackMsg(`Pathway segment blocked. Live routing graph updated.`);
      setBlockModalOpen(false);
      fetchEdges();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to block pathway.');
    }
  };

  const selectedRedrawEdge = edges.find((edge) => edge.id === redrawEdgeId);
  const activeStartNodeId =
    editorMode === 'redraw'
      ? selectedRedrawEdge?.start_node_id
      : editorMode === 'new'
        ? startNodeId
        : undefined;
  const activeEndNodeId =
    editorMode === 'redraw'
      ? selectedRedrawEdge?.end_node_id
      : editorMode === 'new'
        ? endNodeId
        : undefined;
  const activeStartNode = nodes.find((node) => node.id === activeStartNodeId);
  const activeEndNode = nodes.find((node) => node.id === activeEndNodeId);
  const draftRoute =
    editorMode === 'points'
      ? []
      : [
          ...(activeStartNode ? [activeStartNode] : []),
          ...waypoints,
          ...(activeEndNode ? [activeEndNode] : []),
        ];
  const draftSegmentDistances = draftRoute.slice(1).map((point, index) =>
    distanceBetweenMeters(draftRoute[index], point)
  );
  const draftTotalDistance = draftSegmentDistances.reduce((total, distance) => total + distance, 0);
  const originalPointDraft = pointDraft?.id
    ? nodes.find((node) => node.id === pointDraft.id)
    : null;
  const pointDraftIsDirty =
    Boolean(pointDraft) &&
    (!originalPointDraft ||
      pointDraft.name !== originalPointDraft.name ||
      pointDraft.node_type !== originalPointDraft.node_type ||
      pointDraft.lat !== originalPointDraft.lat ||
      pointDraft.lng !== originalPointDraft.lng ||
      pointDraft.is_accessible !== originalPointDraft.is_accessible);
  const connectedSegmentCount = pointDraft?.id
    ? edges.filter(
        (edge) => edge.start_node_id === pointDraft.id || edge.end_node_id === pointDraft.id
      ).length
    : 0;

  const handleEditorModeChange = (mode) => {
    if (mode === editorMode) return;
    if (editorMode === 'points' && mode !== 'points' && pointDraftIsDirty) {
      setErrorMsg('Save or cancel the current point edit before switching tools.');
      return;
    }
    if (editorMode !== 'points' && waypoints.length > 0) {
      setErrorMsg('Save or clear the current pathway bends before switching tools.');
      return;
    }
    setEditorMode(mode);
    setPathEndpointTarget(null);
    setWaypoints([]);
    setErrorMsg('');
    if (mode === 'points') {
      setPointAction('select');
      setPointDraft(null);
      setConfirmDeletePoint(false);
      return;
    }
    setPointDraft(null);
    setPointAction('select');
    if (mode === 'new') {
      setDescription('');
      setPathwayType('walkway');
      setWheelchairAccessible(true);
      setHasStairs(false);
      setHasRamp(false);
      setSlopeDegrees('0');
      return;
    }

    const edge = edges.find((item) => item.id === redrawEdgeId) || edges[0];
    if (edge) {
      setRedrawEdgeId(edge.id);
      setPathwayType(edge.pathway_type || 'walkway');
      setDescription(edge.description || '');
      setWheelchairAccessible(Boolean(edge.is_wheelchair_accessible));
      setHasStairs(Boolean(edge.has_stairs));
      setHasRamp(Boolean(edge.has_ramp));
      setSlopeDegrees(String(edge.slope_degrees ?? 0));
    }
  };

  const handleRedrawEdgeChange = (edgeId) => {
    setRedrawEdgeId(edgeId);
    setWaypoints([]);
    const edge = edges.find((item) => item.id === edgeId);
    if (!edge) return;
    setPathwayType(edge.pathway_type || 'walkway');
    setDescription(edge.description || '');
    setWheelchairAccessible(Boolean(edge.is_wheelchair_accessible));
    setHasStairs(Boolean(edge.has_stairs));
    setHasRamp(Boolean(edge.has_ramp));
    setSlopeDegrees(String(edge.slope_degrees ?? 0));
  };

  const handlePointSelect = (node) => {
    if (editorMode !== 'points' && waypoints.length > 0) {
      setErrorMsg('Save or clear the current pathway bends before editing a point.');
      return;
    }
    if (pointDraftIsDirty) {
      setErrorMsg('Save or cancel the current point edit before selecting another point.');
      return;
    }
    setEditorMode('points');
    setPathEndpointTarget(null);
    setPointAction('select');
    setPointDraft({ ...node });
    setConfirmDeletePoint(false);
    setErrorMsg('');
  };

  const handleMapClick = (point) => {
    if (editorMode === 'points') {
      if (pointAction === 'add') {
        setPointDraft({
          name: '',
          node_type: 'junction',
          lat: point.lat,
          lng: point.lng,
          is_accessible: true,
        });
        setPointAction('select');
        setConfirmDeletePoint(false);
      } else if (pointAction === 'move' && pointDraft) {
        setPointDraft((current) => ({ ...current, lat: point.lat, lng: point.lng }));
        setPointAction('select');
      }
      return;
    }
    setWaypoints((current) => [...current, point]);
  };

  const handleStartAddingPoint = () => {
    if (pointDraftIsDirty) {
      setErrorMsg('Save or cancel the current point edit before adding another point.');
      return;
    }
    setPathEndpointTarget(null);
    setPointDraft(null);
    setPointAction('add');
    setConfirmDeletePoint(false);
    setErrorMsg('');
  };

  const handleCreatePathEndpoint = (target) => {
    if (waypoints.length > 0) {
      setErrorMsg('Save or clear the current pathway bends before creating an endpoint.');
      return;
    }

    setPathEndpointTarget(target);
    setEditorMode('points');
    setPointDraft(null);
    setPointAction('add');
    setConfirmDeletePoint(false);
    setFeedbackMsg('');
    setErrorMsg('');
  };

  const handleSavePoint = async (event) => {
    event.preventDefault();
    if (!pointDraft || !pointDraft.name.trim()) {
      setErrorMsg('Enter a place name for this map point.');
      return;
    }
    if (
      pointDraft.lat === '' ||
      pointDraft.lng === '' ||
      !Number.isFinite(Number(pointDraft.lat)) ||
      !Number.isFinite(Number(pointDraft.lng)) ||
      Number(pointDraft.lat) < -90 ||
      Number(pointDraft.lat) > 90 ||
      Number(pointDraft.lng) < -180 ||
      Number(pointDraft.lng) > 180
    ) {
      setErrorMsg('Enter valid latitude and longitude coordinates.');
      return;
    }

    try {
      setSavingPoint(true);
      setFeedbackMsg('');
      setErrorMsg('');
      const pointData = {
        name: pointDraft.name.trim(),
        node_type: pointDraft.node_type,
        lat: Number(pointDraft.lat),
        lng: Number(pointDraft.lng),
        is_accessible: pointDraft.is_accessible,
      };
      const savedPoint = pointDraft.id
        ? await adminService.updatePathNode(pointDraft.id, pointData)
        : await adminService.createPathNode(pointData);
      if (!pointDraft.id && pathEndpointTarget === 'start') {
        setStartNodeId(savedPoint.id);
      } else if (!pointDraft.id && pathEndpointTarget === 'end') {
        setEndNodeId(savedPoint.id);
      } else if (!pointDraft.id) {
        setStartNodeId(savedPoint.id);
      }

      if (!pointDraft.id && pathEndpointTarget) {
        const endpointLabel = pathEndpointTarget === 'start' ? 'start' : 'destination';
        setEditorMode('new');
        setPointDraft(null);
        setPointAction('select');
        setConfirmDeletePoint(false);
        setPathEndpointTarget(null);
        setFeedbackMsg(`Created "${savedPoint.name}" as the pathway ${endpointLabel}. Choose the other endpoint, then trace the route on the map.`);
        await fetchEdges();
        return;
      }

      setPointDraft(savedPoint);
      setPointAction('select');
      setFeedbackMsg(
        pointDraft.id
          ? `Updated "${savedPoint.name}". ${savedPoint.updated_segment_count} connected segment distance(s) recalculated.`
          : `Created "${savedPoint.name}" and selected it as the next pathway start.`
      );
      await fetchEdges();
    } catch (err) {
      setErrorMsg(getEditorErrorMessage(err, 'Could not save this map point.'));
    } finally {
      setSavingPoint(false);
    }
  };

  const handleConfirmDeletePoint = async () => {
    if (!pointDraft?.id) return;

    try {
      setSavingPoint(true);
      setFeedbackMsg('');
      setErrorMsg('');
      const result = await adminService.deletePathNode(pointDraft.id);
      setFeedbackMsg(result.message);
      setPointDraft(null);
      setConfirmDeletePoint(false);
      setPointAction('select');
      await fetchEdges();
    } catch (err) {
      setErrorMsg(getEditorErrorMessage(err, 'Could not delete this map point.'));
    } finally {
      setSavingPoint(false);
    }
  };

  const handleCancelPointEdit = () => {
    setPointDraft(null);
    setPointAction('select');
    setConfirmDeletePoint(false);
    setErrorMsg('');
    if (pathEndpointTarget) {
      setEditorMode('new');
      setPathEndpointTarget(null);
    }
  };

  const handleSavePathway = async (event) => {
    event.preventDefault();
    if (!activeStartNode || !activeEndNode || activeStartNode.id === activeEndNode.id) {
      setErrorMsg('Choose two different existing pathway nodes before saving.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Enter a short description for this pathway.');
      return;
    }

    try {
      setSavingPathway(true);
      setFeedbackMsg('');
      setErrorMsg('');
      const result = await adminService.drawPathway({
        start_node_id: activeStartNode.id,
        end_node_id: activeEndNode.id,
        waypoints: waypoints.map(({ lat, lng }) => ({ lat, lng })),
        replace_edge_id: editorMode === 'redraw' ? redrawEdgeId : undefined,
        pathway_type: pathwayType,
        description: description.trim(),
        is_wheelchair_accessible: wheelchairAccessible,
        has_stairs: hasStairs,
        has_ramp: hasRamp,
        slope_degrees: Number(slopeDegrees),
      });
      setFeedbackMsg(
        `${result.message} ${result.total_distance_meters} m across ${result.segments.length} segment(s). ${
          editorMode === 'new'
            ? `Start "${activeStartNode.name}" is kept selected; choose another destination to connect it again.`
            : ''
        }`
      );
      setWaypoints([]);
      if (editorMode === 'new') {
        setEndNodeId('');
      }
      await fetchEdges();
    } catch (err) {
      setErrorMsg(getEditorErrorMessage(err, 'Could not save this pathway.'));
    } finally {
      setSavingPathway(false);
    }
  };

  const handleReopen = async (edge) => {
    try {
      setFeedbackMsg('');
      setErrorMsg('');
      await adminService.reopenPathway(edge.id);
      setFeedbackMsg(`Pathway segment reopened and restored to live routing network.`);
      fetchEdges();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to reopen pathway.');
    }
  };

  const filtered = edges.filter(
    (e) =>
      e.id.toLowerCase().includes(search.toLowerCase()) ||
      (e.description && e.description.toLowerCase().includes(search.toLowerCase())) ||
      (e.pathway_type || '').toLowerCase().includes(search.toLowerCase())
  );
  const nodeName = (nodeId) => nodes.find((node) => node.id === nodeId)?.name || nodeId;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <GitFork className="w-6 h-6 text-blue-600" />
            <span>Campus Pathway Editor &amp; Controls</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Draw or redraw walking routes on the campus map, calculate segment distances automatically, and manage closures.
          </p>
        </div>

        <button
          onClick={fetchEdges}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 shadow-2xs transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Pathways</span>
        </button>
      </div>

      {feedbackMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <MapPin className="h-4 w-4 text-blue-600" />
              Draw or edit a pathway
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Trace the real walkway on the satellite map. Each bend becomes a routing point and
              segment distances are calculated automatically.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => handleEditorModeChange('new')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                editorMode === 'new'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              New pathway
            </button>
            <button
              type="button"
              onClick={() => handleEditorModeChange('redraw')}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                editorMode === 'redraw'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Redraw a segment
            </button>
            <button
              type="button"
              onClick={() => handleEditorModeChange('points')}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                editorMode === 'points'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Manage points
            </button>
          </div>
        </div>

        <ol className="mb-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-3">
          {editorMode === 'points' ? (
            <>
              <li><span className="font-bold text-blue-700">1.</span> Click a point to see its place name, or choose Add point.</li>
              <li><span className="font-bold text-blue-700">2.</span> Edit its label, type, or position; moving a point recalculates connected distances.</li>
              <li><span className="font-bold text-blue-700">3.</span> Save changes. Deleting a point removes it and its connected segments from live navigation.</li>
            </>
          ) : (
            <>
              <li><span className="font-bold text-blue-700">1.</span> Choose existing endpoints or create a start or destination node on the map.</li>
              <li><span className="font-bold text-blue-700">2.</span> Click the map at each bend along the actual walkway.</li>
              <li><span className="font-bold text-blue-700">3.</span> Check the preview distance, then save to update live routing.</li>
            </>
          )}
        </ol>

        {loading ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-500">
            Loading pathway map…
          </div>
        ) : nodes.length < 2 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            At least two pathway nodes are needed before a route can be drawn.
          </div>
        ) : (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  {editorMode === 'points'
                    ? pathEndpointTarget
                      ? `Campus map · click to place the pathway ${pathEndpointTarget}`
                      : 'Campus map · click a point to inspect it'
                    : 'Campus map · click to add bends'}
                </p>
                {editorMode === 'points' ? (
                  <span className="text-[10px] text-slate-600">{nodes.length} routing points</span>
                ) : (
                  <div className="flex items-center gap-3 text-[10px] text-slate-600">
                    <span className="flex items-center gap-1"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Start</span>
                    <span className="flex items-center gap-1"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-red-600" /> End</span>
                    <span className="flex items-center gap-1"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-violet-600" /> New bend</span>
                  </div>
                )}
              </div>
              <PathwayEditorMap
                nodes={nodes}
                edges={edges}
                waypoints={editorMode === 'points' ? [] : waypoints}
                startNode={activeStartNode}
                endNode={activeEndNode}
                selectedEdgeId={editorMode === 'redraw' ? redrawEdgeId : ''}
                editorMode={editorMode}
                pointAction={pointAction}
                pointDraft={pointDraft}
                onMapClick={handleMapClick}
                onNodeSelect={handlePointSelect}
              />
              {editorMode === 'points' ? (
                <p className="mt-3 text-xs text-slate-600">
                  {pointAction === 'add'
                  ? pathEndpointTarget
                    ? `Click the map where you want the pathway ${pathEndpointTarget}.`
                    : 'Click the map where you want the new routing point.'
                    : pointAction === 'move'
                      ? 'Click the new position for the selected point.'
                      : pointDraft
                        ? `Selected: ${pointDraft.name || 'New point'}`
                        : 'Select a map point, or choose “Add point” in the editor.'}
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="font-semibold text-slate-800">
                  Preview: {draftTotalDistance.toFixed(1)} m · {draftSegmentDistances.length} segment(s) · {waypoints.length} bend(s)
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setWaypoints((current) => current.slice(0, -1))}
                    disabled={waypoints.length === 0}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Undo bend
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaypoints([])}
                    disabled={waypoints.length === 0}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Clear bends
                  </button>
                </div>
                </div>
              )}
            </div>

            {editorMode === 'points' ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {pathEndpointTarget
                      ? `Create pathway ${pathEndpointTarget}`
                      : 'Routing points'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {pathEndpointTarget
                    ? 'Click the map, name the new point, and save. It will be selected as the pathway endpoint automatically.'
                    : 'Click a map point to see its current place name and edit it. You can also add a new point or pick a new position for the selected one.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleStartAddingPoint}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                      pointAction === 'add'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add point
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPointAction('move');
                      setErrorMsg('');
                    }}
                    disabled={!pointDraft}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                      pointAction === 'move'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Move selected
                  </button>
                </div>

                {pointAction === 'add' && (
                  <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-900">
                    Click the map where the new routing point should be placed.
                  </p>
                )}
                {pointAction === 'move' && pointDraft && (
                  <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-900">
                    Click the new map position for <strong>{pointDraft.name || 'this point'}</strong>.
                    Its connected segment distances update when you save.
                  </p>
                )}

                {!pointDraft && pointAction !== 'add' && (
                  <div className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                    Select a point on the map to inspect its label and properties. To create one,
                    choose <strong>Add point</strong> and click its location.
                  </div>
                )}

                {pointDraft && (
                  <form onSubmit={handleSavePoint} className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-900">
                      {pointDraft.id ? 'Edit routing point' : 'Create routing point'}
                    </h4>
                    <div>
                      <label htmlFor="point-name" className="mb-1 block text-xs font-semibold text-slate-700">
                        Place name
                      </label>
                      <input
                        id="point-name"
                        value={pointDraft.name}
                        onChange={(event) =>
                          setPointDraft((current) => ({ ...current, name: event.target.value }))
                        }
                        maxLength={255}
                        placeholder="e.g. Library north entrance"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        required
                      />
                    </div>

                    <div>
                      <label htmlFor="point-type" className="mb-1 block text-xs font-semibold text-slate-700">
                        Point type
                      </label>
                      <select
                        id="point-type"
                        value={pointDraft.node_type}
                        onChange={(event) =>
                          setPointDraft((current) => ({ ...current, node_type: event.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      >
                        <option value="junction">Junction</option>
                        <option value="pathway_point">Pathway point</option>
                        <option value="entrance">Entrance</option>
                        <option value="gate">Gate</option>
                        <option value="ramp">Ramp</option>
                        <option value="stair">Stairway</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <p className="col-span-2 text-[11px] leading-relaxed text-slate-600">
                        Coordinates are filled from the map automatically. To adjust them, use
                        <strong> Move selected</strong> and click the new location.
                      </p>
                      <div>
                        <label htmlFor="point-lat" className="mb-1 block text-xs font-semibold text-slate-700">
                          Latitude
                        </label>
                        <input
                          id="point-lat"
                          type="number"
                          min="-90"
                          max="90"
                          step="any"
                          value={pointDraft.lat}
                          onChange={(event) =>
                            setPointDraft((current) => ({
                              ...current,
                              lat: event.target.value === '' ? '' : Number(event.target.value),
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          required
                        />
                      </div>
                      <div>
                        <label htmlFor="point-lng" className="mb-1 block text-xs font-semibold text-slate-700">
                          Longitude
                        </label>
                        <input
                          id="point-lng"
                          type="number"
                          min="-180"
                          max="180"
                          step="any"
                          value={pointDraft.lng}
                          onChange={(event) =>
                            setPointDraft((current) => ({
                              ...current,
                              lng: event.target.value === '' ? '' : Number(event.target.value),
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          required
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={pointDraft.is_accessible}
                        onChange={(event) =>
                          setPointDraft((current) => ({
                            ...current,
                            is_accessible: event.target.checked,
                          }))
                        }
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      Point is wheelchair accessible
                    </label>

                    {pointDraft.id && connectedSegmentCount > 0 && (
                      <p className="text-[11px] leading-relaxed text-slate-600">
                        Connected to {connectedSegmentCount} pathway segment(s). Saving a new
                        position recalculates their distances.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={savingPoint || !pointDraftIsDirty}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingPoint ? 'Saving…' : 'Save point'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelPointEdit}
                        disabled={savingPoint}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>

                    {pointDraft.id && (
                      <div className="border-t border-slate-100 pt-3">
                        {confirmDeletePoint ? (
                          <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
                            <p className="text-xs leading-relaxed text-red-900">
                              Remove <strong>{pointDraft.name}</strong> and its {connectedSegmentCount}
                              {' '}connected segment(s) from the live map and navigation? Route history
                              and QR checkpoint references are retained.
                            </p>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePoint(false)}
                                disabled={savingPoint}
                                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                              >
                                Keep point
                              </button>
                              <button
                                type="button"
                                onClick={handleConfirmDeletePoint}
                                disabled={savingPoint}
                                className="flex-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {savingPoint ? 'Deleting…' : 'Delete point'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePoint(true)}
                            disabled={savingPoint}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete point and connected segments
                          </button>
                        )}
                      </div>
                    )}
                  </form>
                )}
              </div>
            ) : (
            <form onSubmit={handleSavePathway} className="space-y-3">
              {editorMode === 'redraw' ? (
                <div>
                  <label htmlFor="redraw-edge" className="mb-1 block text-xs font-semibold text-slate-700">
                    Segment to redraw
                  </label>
                  <select
                    id="redraw-edge"
                    value={redrawEdgeId}
                    onChange={(event) => handleRedrawEdgeChange(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    required
                  >
                    <option value="">Select a segment</option>
                    {edges.map((edge) => (
                      <option key={edge.id} value={edge.id}>
                        {edge.description || edge.id} ({edge.distance_meters} m)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  <div>
                    <label htmlFor="path-start" className="mb-1 block text-xs font-semibold text-slate-700">
                      Start at existing node
                    </label>
                    <select
                      id="path-start"
                      value={startNodeId}
                      onChange={(event) => setStartNodeId(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      required
                    >
                      <option value="">Choose start node</option>
                      {nodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCreatePathEndpoint('start')}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800"
                    >
                      <Plus className="h-3 w-3" />
                      Create new start node on map
                    </button>
                  </div>
                  <div>
                    <label htmlFor="path-end" className="mb-1 block text-xs font-semibold text-slate-700">
                      Connect to existing node
                    </label>
                    <select
                      id="path-end"
                      value={endNodeId}
                      onChange={(event) => setEndNodeId(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      required
                    >
                      <option value="">Choose end node</option>
                      {nodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCreatePathEndpoint('end')}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800"
                    >
                      <Plus className="h-3 w-3" />
                      Create new destination node on map
                    </button>
                  </div>
                </div>
              )}
              {editorMode === 'new' && (
                <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                  One node can connect to many destinations. After saving a path, its start stays selected so you can choose another destination.
                </p>
              )}

              {editorMode === 'redraw' && selectedRedrawEdge && (
                <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
                  Redrawing between <strong>{activeStartNode?.name}</strong> and <strong>{activeEndNode?.name}</strong>.
                </div>
              )}

              <div>
                <label htmlFor="pathway-type" className="mb-1 block text-xs font-semibold text-slate-700">
                  Pathway type
                </label>
                <select
                  id="pathway-type"
                  value={pathwayType}
                  onChange={(event) => setPathwayType(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="walkway">Walkway</option>
                  <option value="paved">Paved</option>
                  <option value="road">Road</option>
                  <option value="ramp">Ramp</option>
                  <option value="stairs">Stairs</option>
                  <option value="indoor_corridor">Indoor corridor</option>
                </select>
              </div>

              <div>
                <label htmlFor="pathway-description" className="mb-1 block text-xs font-semibold text-slate-700">
                  Description
                </label>
                <input
                  id="pathway-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={500}
                  placeholder="e.g. North walkway beside the library"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                  <input
                    type="checkbox"
                    checked={wheelchairAccessible}
                    onChange={(event) => setWheelchairAccessible(event.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  Wheelchair accessible
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                  <input
                    type="checkbox"
                    checked={hasStairs}
                    onChange={(event) => {
                      setHasStairs(event.target.checked);
                      if (event.target.checked) {
                        setHasRamp(false);
                        setWheelchairAccessible(false);
                      }
                    }}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  Has stairs
                </label>
                <label className="col-span-2 flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                  <input
                    type="checkbox"
                    checked={hasRamp}
                    onChange={(event) => {
                      setHasRamp(event.target.checked);
                      if (event.target.checked) setHasStairs(false);
                    }}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  Has ramp
                </label>
              </div>

              <div>
                <label htmlFor="slope-degrees" className="mb-1 block text-xs font-semibold text-slate-700">
                  Slope (degrees)
                </label>
                <input
                  id="slope-degrees"
                  type="number"
                  min="0"
                  max="90"
                  step="0.1"
                  value={slopeDegrees}
                  onChange={(event) => setSlopeDegrees(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <p className="rounded-lg bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
                Saving writes the new points and calculated segment distances to the database, then refreshes live route finding. No reseed is needed.
              </p>
              <button
                type="submit"
                disabled={savingPathway || !activeStartNode || !activeEndNode || activeStartNode.id === activeEndNode.id}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {savingPathway ? 'Saving pathway…' : editorMode === 'redraw' ? 'Save redrawn segment' : 'Save new pathway'}
              </button>
            </form>
            )}
          </div>
        )}
      </section>

      {/* Pathways Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Pathway Segment</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Distance</th>
                <th className="px-5 py-3.5">Accessibility</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((edge) => (
                <tr key={edge.id} className="hover:bg-slate-50 transition">
                  <td className="px-5 py-3 font-semibold text-slate-800">
                    <div>{edge.description || edge.id}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {nodeName(edge.start_node_id)} &rarr; {nodeName(edge.end_node_id)}
                    </div>
                  </td>
                  <td className="px-5 py-3 capitalize">{edge.pathway_type}</td>
                  <td className="px-5 py-3 font-mono">{edge.distance_meters} m</td>
                  <td className="px-5 py-3">
                    {edge.is_wheelchair_accessible ? (
                      <span className="text-emerald-600 font-medium flex items-center gap-1">
                        <Accessibility className="w-3.5 h-3.5" />
                        Ramped / Level
                      </span>
                    ) : (
                      <span className="text-amber-600 font-medium">⚠️ Has Steps</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {edge.is_blocked ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-red-100 text-red-800">
                        Blocked
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {edge.is_blocked ? (
                      <button
                        onClick={() => handleReopen(edge)}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Reopen</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleOpenBlockModal(edge)}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg text-xs font-semibold transition"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Block</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Block Reason Modal */}
      {blockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Lock className="w-5 h-5 text-red-600" />
              <span>Block Pathway Segment</span>
            </h3>

            <p className="text-xs text-slate-600">
              Marking this pathway blocked will immediately prune it from the navigation graph. Active route solvers will bypass this segment.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for Closure
              </label>
              <textarea
                rows={3}
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                className="w-full p-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-red-500 bg-slate-50"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBlockModalOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBlock}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-sm"
              >
                Confirm Block
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
