import { traverseTree, type KnowledgeTree } from "../converter/tree.js";
import { SELECT_KNOWLEDGE_SUBTREES_PROMPT_EN } from "../prompt/tree.js";
import { openAIClient } from "./openai.js";

export async function selectKnowledgeSubtreeIds(
  candidateTrees: KnowledgeTree[],
  context: string,
  maxDepth: number,
  refinement = false,
): Promise<Set<string>> {
  if (candidateTrees.length === 0) return new Set();

  const candidateNodeIds = new Map<string, string>();
  const sequentialNodeIds = new Map<string, string>();
  for (const tree of candidateTrees) {
    traverseTree(tree, (node) => {
      const sequentialId = sequentialNodeIds.get(node.id) ?? String(candidateNodeIds.size + 1);
      sequentialNodeIds.set(node.id, sequentialId);
      candidateNodeIds.set(sequentialId, node.id);
      node.id = sequentialId;
    });
  }
  if (!refinement) {
    for (const tree of candidateTrees) candidateNodeIds.delete(tree.id);
  }
  if (!candidateNodeIds.size) return new Set();

  const prompt = `${context}\n## Candidate Knowledge Trees (Relative Depth 0–${maxDepth})\n${JSON.stringify(candidateTrees, null, 2)}`;
  const MAX_RETRY_ON_SELECTION = 5;
  for (let retry = 0; retry < MAX_RETRY_ON_SELECTION; retry++) {
    try {
      const result = await openAIClient.getResponse(prompt, SELECT_KNOWLEDGE_SUBTREES_PROMPT_EN(maxDepth, refinement), false);
      const { nodeIds } = JSON.parse(result);
      if (!Array.isArray(nodeIds) || !nodeIds.every((id) => typeof id === "string" && candidateNodeIds.has(id))) {
        throw new Error("Invalid subtree selection");
      }
      return new Set(nodeIds.map((id) => candidateNodeIds.get(id)!));
    } catch (error) {
      if (retry === MAX_RETRY_ON_SELECTION - 1) {
        throw new Error("Failed to select knowledge subtrees", { cause: error });
      }
    }
  }
  throw new Error("Failed to select knowledge subtrees");
}
