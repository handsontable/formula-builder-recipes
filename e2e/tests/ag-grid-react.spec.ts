import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("ag-grid-react");

runConformanceSuite(target, { title: target.name });
