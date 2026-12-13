import { convertString } from "../utils/values.js";

export type Operation =
  | {
      type: "add";
      parentId: string;
      node: {
        id: string;
        name: string;
        description: string;
        conceptIds: string[];
      };
    }
  | {
      type: "update";
      nodeId: string;
      name?: string;
      description?: string;
      addConceptIds?: string[];
    };

export type OperationResult = {
  operations: Operation[];
};

export function convertOperationResult(data: any): OperationResult {
  return {
    operations: Array.isArray(data.operations) ? data.operations.map(convertOperation) : [],
  };
}

export function convertOperation(data: any): Operation {
  if (data.type === "add") {
    return {
      type: "add",
      parentId: convertString(data.parentId),
      node: {
        id: convertString(data.node.id),
        name: convertString(data.node.name),
        description: convertString(data.node.description),
        conceptIds: Array.isArray(data.node.conceptIds) ? data.node.conceptIds.map(convertString) : [],
      },
    };
  } else if (data.type === "update") {
    return {
      type: "update",
      nodeId: convertString(data.nodeId),
      name: convertString(data.name),
      description: convertString(data.description),
      addConceptIds: Array.isArray(data.addConceptIds) ? data.addConceptIds.map(convertString) : [],
    };
  }
  throw new Error("Invalid operation type");
}