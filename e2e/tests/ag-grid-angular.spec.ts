import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("ag-grid-angular");

runConformanceSuite(target, { title: target.name });
