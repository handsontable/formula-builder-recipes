import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("ag-grid-vue");

runConformanceSuite(target, { title: target.name });
