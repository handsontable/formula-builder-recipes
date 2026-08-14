import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("ag-grid-js");

runConformanceSuite(target, { title: target.name });
