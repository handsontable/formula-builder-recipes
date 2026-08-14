import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("mui-data-grid");

runConformanceSuite(target, { title: target.name });
