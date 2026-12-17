from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


class PathNodeInput(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    node_type: Literal["entrance", "junction", "pathway_point", "gate", "stair", "ramp"] = "junction"
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    is_accessible: bool = True

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Point name cannot be blank.")
        return normalized


class PathwayPoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class PathwayDrawRequest(BaseModel):
    start_node_id: str
    end_node_id: str
    waypoints: list[PathwayPoint] = Field(default_factory=list, max_length=100)
    replace_edge_id: Optional[str] = None
    pathway_type: Literal["paved", "road", "walkway", "stairs", "ramp", "indoor_corridor"] = "walkway"
    description: str = Field(min_length=1, max_length=500)
    is_wheelchair_accessible: bool = True
    has_stairs: bool = False
    has_ramp: bool = False
    slope_degrees: float = Field(default=0.0, ge=0, le=90)
