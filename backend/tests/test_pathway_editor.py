from fastapi.testclient import TestClient
from app.database.session import SessionLocal
from app.main import app
from app.navigation.graph import graph_manager, haversine_distance_meters
from app.models.pathway import DELETED_PATH_EDGE_REASON, DELETED_PATH_NODE_TYPE
import app.models as m


client = TestClient(app)


def test_pathway_editor_requires_admin():
    response = client.post(
        "/api/admin/paths/draw",
        json={
            "start_node_id": "node-gate-main",
            "end_node_id": "node-ent-ece",
            "description": "Test pathway",
        },
    )
    assert response.status_code == 401


def test_admin_draws_pathway_and_calculates_segment_distances():
    login_response = client.post(
        "/api/auth/login",
        json={
            "username": "admin@srinivasgroup.com",
            "password": "AdminPassword123!",
        },
    )
    assert login_response.status_code == 200
    headers = {"Authorization": f"Bearer {login_response.json()['access_token']}"}

    nodes = client.get("/api/navigation/nodes").json()
    start = next(node for node in nodes if node["id"] == "node-gate-main")
    end = next(node for node in nodes if node["id"] == "node-ent-ece")
    waypoint = {"lat": 12.8742, "lng": 74.9398}
    result = None
    try:
        response = client.post(
            "/api/admin/paths/draw",
            headers=headers,
            json={
                "start_node_id": start["id"],
                "end_node_id": end["id"],
                "waypoints": [waypoint],
                "description": "Pathway editor test route",
                "pathway_type": "walkway",
            },
        )

        assert response.status_code == 201
        result = response.json()
        assert len(result["waypoints"]) == 1
        assert len(result["segments"]) == 2
        expected_distance = (
            haversine_distance_meters(start["lat"], start["lng"], waypoint["lat"], waypoint["lng"])
            + haversine_distance_meters(waypoint["lat"], waypoint["lng"], end["lat"], end["lng"])
        )
        assert abs(result["total_distance_meters"] - expected_distance) < 0.2
        assert all(segment["distance_meters"] > 0 for segment in result["segments"])
        assert graph_manager.graph.has_edge(start["id"], result["waypoints"][0]["id"])
        assert graph_manager.graph.has_edge(result["waypoints"][0]["id"], end["id"])
    finally:
        if result:
            db = SessionLocal()
            try:
                saved_ids = [segment["id"] for segment in result["segments"]]
                waypoint_ids = [point["id"] for point in result["waypoints"]]
                db.query(m.PathEdge).filter(m.PathEdge.id.in_(saved_ids)).delete(synchronize_session=False)
                db.query(m.PathNode).filter(m.PathNode.id.in_(waypoint_ids)).delete(synchronize_session=False)
                db.commit()
                graph_manager.build_graph(db)
            finally:
                db.close()


def test_one_pathway_node_can_connect_to_multiple_destinations():
    login_response = client.post(
        "/api/auth/login",
        json={
            "username": "admin@srinivasgroup.com",
            "password": "AdminPassword123!",
        },
    )
    assert login_response.status_code == 200
    headers = {"Authorization": f"Bearer {login_response.json()['access_token']}"}
    start_node_id = "node-gate-main"
    created_node_ids = []
    created_edge_ids = []

    try:
        for index, (lat, lng) in enumerate(
            [(12.8747, 74.9402), (12.8749, 74.9398)],
            start=1,
        ):
            node_response = client.post(
                "/api/admin/path-nodes",
                headers=headers,
                json={
                    "name": f"Branch destination {index}",
                    "node_type": "junction",
                    "lat": lat,
                    "lng": lng,
                    "is_accessible": True,
                },
            )
            assert node_response.status_code == 201
            destination_id = node_response.json()["id"]
            created_node_ids.append(destination_id)

            pathway_response = client.post(
                "/api/admin/paths/draw",
                headers=headers,
                json={
                    "start_node_id": start_node_id,
                    "end_node_id": destination_id,
                    "description": f"Branch connection {index}",
                },
            )
            assert pathway_response.status_code == 201
            created_edge_ids.extend(
                segment["id"] for segment in pathway_response.json()["segments"]
            )

        assert all(
            graph_manager.graph.has_edge(start_node_id, destination_id)
            for destination_id in created_node_ids
        )
    finally:
        db = SessionLocal()
        try:
            if created_edge_ids:
                db.query(m.PathEdge).filter(
                    m.PathEdge.id.in_(created_edge_ids)
                ).delete(synchronize_session=False)
            if created_node_ids:
                db.query(m.PathNode).filter(
                    m.PathNode.id.in_(created_node_ids)
                ).delete(synchronize_session=False)
            db.commit()
            graph_manager.build_graph(db)
        finally:
            db.close()


def test_admin_can_create_move_and_delete_a_pathway_point():
    login_response = client.post(
        "/api/auth/login",
        json={
            "username": "admin@srinivasgroup.com",
            "password": "AdminPassword123!",
        },
    )
    assert login_response.status_code == 200
    headers = {"Authorization": f"Bearer {login_response.json()['access_token']}"}
    start = next(
        node for node in client.get("/api/navigation/nodes").json()
        if node["id"] == "node-gate-main"
    )
    node_id = None

    try:
        create_response = client.post(
            "/api/admin/path-nodes",
            headers=headers,
            json={
                "name": "Temporary route point",
                "node_type": "junction",
                "lat": 12.8745,
                "lng": 74.9398,
                "is_accessible": True,
            },
        )
        assert create_response.status_code == 201
        node_id = create_response.json()["id"]

        draw_response = client.post(
            "/api/admin/paths/draw",
            headers=headers,
            json={
                "start_node_id": start["id"],
                "end_node_id": node_id,
                "description": "Temporary point test segment",
                "pathway_type": "walkway",
            },
        )
        assert draw_response.status_code == 201
        segment_id = draw_response.json()["segments"][0]["id"]

        block_response = client.patch(
            f"/api/admin/paths/{segment_id}/block",
            headers=headers,
        )
        assert block_response.status_code == 200
        reopen_response = client.patch(
            f"/api/admin/paths/{segment_id}/reopen",
            headers=headers,
        )
        assert reopen_response.status_code == 200

        new_position = {"lat": 12.8743, "lng": 74.9396}
        update_response = client.put(
            f"/api/admin/path-nodes/{node_id}",
            headers=headers,
            json={
                "name": "Updated route point",
                "node_type": "entrance",
                **new_position,
                "is_accessible": False,
            },
        )
        assert update_response.status_code == 200
        assert update_response.json()["name"] == "Updated route point"
        assert update_response.json()["updated_segment_count"] == 1

        updated_edge = next(
            edge
            for edge in client.get("/api/navigation/edges").json()
            if edge["id"] == segment_id
        )
        expected_distance = haversine_distance_meters(
            start["lat"],
            start["lng"],
            new_position["lat"],
            new_position["lng"],
        )
        assert abs(updated_edge["distance_meters"] - expected_distance) < 0.02

        delete_response = client.delete(
            f"/api/admin/path-nodes/{node_id}",
            headers=headers,
        )
        assert delete_response.status_code == 200
        assert delete_response.json()["deleted_segment_count"] == 1
        assert all(
            node["id"] != node_id
            for node in client.get("/api/navigation/nodes").json()
        )
        assert all(
            edge["id"] != segment_id
            for edge in client.get("/api/navigation/edges").json()
        )
        assert client.patch(
            f"/api/admin/paths/{segment_id}/reopen",
            headers=headers,
        ).status_code == 404

        db = SessionLocal()
        try:
            deleted_node = db.query(m.PathNode).filter(m.PathNode.id == node_id).first()
            deleted_edge = db.query(m.PathEdge).filter(m.PathEdge.id == segment_id).first()
            assert deleted_node.node_type == DELETED_PATH_NODE_TYPE
            assert deleted_edge.block_reason == DELETED_PATH_EDGE_REASON
            assert not graph_manager.graph.has_node(node_id)
        finally:
            db.close()
    finally:
        if node_id:
            db = SessionLocal()
            try:
                db.query(m.PathEdge).filter(
                    (m.PathEdge.start_node_id == node_id)
                    | (m.PathEdge.end_node_id == node_id)
                ).delete(synchronize_session=False)
                db.query(m.PathNode).filter(m.PathNode.id == node_id).delete(
                    synchronize_session=False
                )
                db.commit()
                graph_manager.build_graph(db)
            finally:
                db.close()
