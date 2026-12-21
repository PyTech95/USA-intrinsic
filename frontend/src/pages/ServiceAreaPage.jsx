import React from "react";
import { useParams, Navigate } from "react-router-dom";
import { LOCATIONS, LocationRoute } from "./LocationPage";

// /service-areas/:slug. Every service area (New York, New Jersey, Paterson, Boston, Washington DC)
// uses the full city layout in LocationPage. Pages of LOCATIONS that live elsewhere (the law firms
// page) are not reachable here.
export default function ServiceAreaPage() {
  const { slug } = useParams();
  const location = LOCATIONS[slug];
  if (!location || (location.path && location.path !== `/service-areas/${slug}`)) return <Navigate to="/contact" replace />;
  return <LocationRoute d={location} />;
}
