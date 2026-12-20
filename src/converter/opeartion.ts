import { convertString } from "../utils/values.js";
import { isKnowledgeTreeType, type KnowledgeTree } from "./tree.js";

export type Operation =
  | {
      type: "add";
      parentId: string;
      node: {
        id: string;
        name: string;
        description: string;
        type: KnowledgeTree["type"];
        conceptIds: string[];
      };
    }
  | {
      type: "update";
      nodeId: string;
      name?: string;
      description?: string;
      nodeType?: KnowledgeTree["type"];
      addConceptIds?: string[];
    };

export type OperationResult = {
  operations: Operation[];
};

export function restoreOperationNodeIds(
  result: OperationResult,
  originalNodeIds: ReadonlyMap<string, string>,
): OperationResult {
  const nodeIds = new Map(originalNodeIds);
  const resolveNodeId = (id: string): string => {
    const originalId = nodeIds.get(id);
    if (originalId === undefined) {
      throw new Error(`Unknown node ID: ${id}`);
    }
    return originalId;
  };

  return {
    operations: result.operations.map((operation) => {
      if (operation.type === "update") {
        return { ...operation, nodeId: resolveNodeId(operation.nodeId) };
      }

      const parentId = resolveNodeId(operation.parentId);
      if (!operation.node.id || nodeIds.has(operation.node.id)) {
        throw new Error(`Invalid or duplicate new node ID: ${operation.node.id}`);
      }
      const id = crypto.randomUUID();
      nodeIds.set(operation.node.id, id);
      return { ...operation, parentId, node: { ...operation.node, id } };
    }),
  };
}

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
        type: isKnowledgeTreeType(data.node.type) ? data.node.type : "topic",
        conceptIds: Array.isArray(data.node.conceptIds) ? data.node.conceptIds.map(convertString) : [],
      },
    };
  } else if (data.type === "update") {
    return {
      type: "update",
      nodeId: convertString(data.nodeId),
      name: typeof data.name === "string"
        ? data.name
        : undefined,
      description: typeof data.description === "string"
        ? data.description
        : undefined,
      ...(isKnowledgeTreeType(data.nodeType) ? { nodeType: data.nodeType } : {}),
      addConceptIds: Array.isArray(data.addConceptIds)
        ? data.addConceptIds.map(convertString)
        : [],
    };
  }
  throw new Error("Invalid operation type");
}
