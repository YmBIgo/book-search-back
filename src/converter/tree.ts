import { openAIClient } from "../llm/openai.js";
import { JUDGE_SURPRISE_PROMPT } from "../prompt/tree.js";
import { convertString } from "../utils/values.js";
import type { Operation, OperationResult } from "./opeartion.js";

const ALLOWED_TYPES: readonly KnowledgeTree["type"][] = [
  "topic",
  "definition",
  "theorem",
  "lemma",
  "assumption",
  "proof_step",
  "intuition",
  "example"
];

const ALLOWED_SURPRISES: readonly KnowledgeTree["surprise"][] = [
  "low",
  "medium",
  "high",
  "very_low",
  "very_high"
]; 

export type KnowledgeTree = {
  id: string;
  name: string;
  description: string;
  type:
    | "topic"
    | "definition"
    | "theorem"
    | "lemma"
    | "assumption"
    | "proof_step"
    | "intuition"
    | "example";
  surprise: SurpriseLevel;
  surpriseReason?: string;
  segmentIds?: string[];
  conceptIds?: string[];
  conceptOriginal?: string[];
  // conceptShort?: string[];
  children: KnowledgeTree[];
};

export function isKnowledgeTreeType(value: unknown): value is KnowledgeTree["type"] {
  return ALLOWED_TYPES.some((type) => type === value);
}

export function isKnowledgeTreeSurprice(value: unknown): value is KnowledgeTree["surprise"] {
  return ALLOWED_SURPRISES.some((surprise) => surprise === value);
}


export function convertToKnowledgeTree(data: any): KnowledgeTree {
  return {
    id: convertString(data.id) || crypto.randomUUID(),
    name: convertString(data.name),
    description: convertString(data.description),
    type: isKnowledgeTreeType(data.type) ? data.type : "topic",
    surprise: isKnowledgeTreeSurprice(data.surprise) ? data.surprise : "very_low",
    surpriseReason: convertString(data.surpriseReason) || "",
    segmentIds: Array.isArray(data.segmentIds) ? data.segmentIds.map(convertString) : [],
    conceptIds: Array.isArray(data.conceptIds) ? data.conceptIds.map(convertString) : [],
    conceptOriginal: Array.isArray(data.conceptOriginal) ? data.conceptOriginal.map(convertString) : [],
    // conceptShort: Array.isArray(data.conceptShort) ? data.conceptShort.map(convertString) : [],
    children: Array.isArray(data.children || []) ? data.children.map(convertToKnowledgeTree) : [],
  };
}

export function convertToKnowledgeTreeWithoutSegmentIds(data: any, maxDepth = Infinity): KnowledgeTree {
  return {
    id: convertString(data.id),
    name: convertString(data.name),
    description: convertString(data.description),
    type: isKnowledgeTreeType(data.type) ? data.type : "topic",
    surprise: isKnowledgeTreeSurprice(data.surprise) ? data.surprise : "very_low",
    surpriseReason: convertString(data.surpriseReason) || "",
    children: maxDepth > 0 && Array.isArray(data.children)
      ? data.children.map((child: any) => convertToKnowledgeTreeWithoutSegmentIds(child, maxDepth - 1))
      : [],
  };
}

export function selectKnowledgeSubtrees(tree: KnowledgeTree, selectedNodeIds: ReadonlySet<string>): KnowledgeTree {
  function select(node: KnowledgeTree): KnowledgeTree | null {
    if (selectedNodeIds.has(node.id)) {
      return convertToKnowledgeTreeWithoutSegmentIds(node);
    }

    const children = node.children.map(select).filter((child) => child !== null);
    if (!children.length) return null;

    return { ...convertToKnowledgeTreeWithoutSegmentIds(node, 0), children };
  }

  return {
    ...convertToKnowledgeTreeWithoutSegmentIds(tree, 0),
    children: tree.children.map(select).filter((child) => child !== null),
  };
}

export function getSelectedKnowledgeSubtreeRoots(tree: KnowledgeTree, selectedNodeIds: ReadonlySet<string>): KnowledgeTree[] {
  const roots: KnowledgeTree[] = [];
  traverseTree(tree, (node) => {
    if (selectedNodeIds.has(node.id)) roots.push(node);
  });
  return roots;
}

export function traverseTree(tree: KnowledgeTree, callback: (node: KnowledgeTree) => void) {
  callback(tree);
  for (const child of tree.children) {
    traverseTree(child, callback);
  }
}

export type SurpriseEvaluationInput = {
  paperTitle: string;
  predictedContent: string;
  operation: Operation;
};

export type SurpriseLevel =
  | "very_low"
  | "low"
  | "medium"
  | "high"
  | "very_high";

export type SurpriseEvaluationResult = {
  surprise: SurpriseLevel;
  reason: string;
};

export function convertToSurpriseEvaluationResult(data: any): SurpriseEvaluationResult {
  return {
    surprise: ["very_low", "low", "medium", "high", "very_high"].includes(data.surprise) ? data.surprise : "very_low",
    reason: typeof data.reason === "string" ? convertString(data.reason) : "",
  };
}

export const generateTreeByOperation = async (
  currentTree: KnowledgeTree | null,
  operations: OperationResult,
  index: string,
  predictedText: string,
  paperTitle: string
): Promise<KnowledgeTree> => {
  if (!currentTree) {
    throw new Error("Current tree is null");
  }

  const nextTree = structuredClone(currentTree);
  const nodeMap = new Map<string, KnowledgeTree>();

  traverseTree(nextTree, (node) => {
    if (nodeMap.has(node.id)) {
      throw new Error(`Duplicate node ID: ${node.id}`);
    }

    nodeMap.set(node.id, node);
  });

  for (const op of operations.operations) {
    if (op.type === "add") {
      let surprise = "very_low" as "low" | "medium" | "high" | "very_low" | "very_high"; // Default surprise level
      let surpriseReason = ""; // Default surprise reason
      try {
        if (!predictedText) {
          throw new Error("Predicted text is empty");
        }
        const surprisePrompt = `Paper Title: ${paperTitle}\nPredicted Content: ${predictedText}\nOperation: ${JSON.stringify(op)}`;
        const surpriseEvaluationString = await openAIClient.getResponse(
          surprisePrompt,
          JUDGE_SURPRISE_PROMPT,
          false,
          0,
          "gpt-6.1-terra"
        );
        const surpriseEvaluation = convertToSurpriseEvaluationResult(JSON.parse(surpriseEvaluationString));
        surprise = surpriseEvaluation.surprise;
        surpriseReason = surpriseEvaluation.reason;
      } catch (error) {
        console.error(`Error processing operation at index ${index}:`, error);
      }
      const parent = nodeMap.get(op.parentId);

      if (!parent) {
        throw new Error(`Parent not found: ${op.parentId}`);
      }

      if (nodeMap.has(op.node.id)) {
        throw new Error(`Duplicate node ID: ${op.node.id}`);
      }

      const newNode: KnowledgeTree = {
        id: op.node.id,
        name: op.node.name,
        description: op.node.description,
        type: op.node.type,
        segmentIds: [index],
        surprise: surprise,
        surpriseReason: surpriseReason,
        conceptIds: op.node.conceptIds,
        children: [],
      };

      parent.children.push(newNode);
      nodeMap.set(newNode.id, newNode);

    } else if (op.type === "update") {
      const node = nodeMap.get(op.nodeId);

      if (!node) {
        throw new Error(`Node not found: ${op.nodeId}`);
      }

      if (op.name?.trim()) {
        node.name = op.name;
      } else {
        node.name = node.name; // Keep the existing name if op.name is undefined
      }

      if (op.description?.trim() !== undefined) {
        node.description = op.description;
      }
      if (op.nodeType !== undefined) {
        node.type = op.nodeType;
      }
      node.segmentIds = [...new Set([...(node.segmentIds ?? []), index])];
      if (op.addConceptIds !== undefined) {
        node.conceptIds = [...new Set([...(node.conceptIds ?? []), ...op.addConceptIds])];
      }
    }
  }

  return nextTree;
};
