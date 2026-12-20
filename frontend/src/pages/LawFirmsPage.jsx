import React from "react";
import { LOCATIONS, LocationRoute } from "./LocationPage";

// /industries/law-firms: IT support and cybersecurity for New York law firms, in the city page layout.
export default function LawFirmsPage() {
  return <LocationRoute d={LOCATIONS["law-firms"]} />;
}
