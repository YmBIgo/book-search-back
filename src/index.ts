import fs from "fs/promises";
import { convertToKnowledgeTree, convertToKnowledgeTreeWithoutSegmentIds, generateTreeByOperation, getSelectedKnowledgeSubtreeRoots, selectKnowledgeSubtrees, traverseTree, type KnowledgeTree } from "./converter/tree.js";
import { openAIClient } from "./llm/openai.js";
import { selectKnowledgeSubtreeIds } from "./llm/select.js";
import { ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN, GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN, PREDICT_NEXT_TEXT_PROMPT } from "./prompt/tree.js";
import { convertSegmentAnalysis, convertSegmentAnalysisWithPrefixSuffix } from "./converter/segment.js";
import { convertOperationResult, restoreOperationNodeIds, type OperationResult } from "./converter/opeartion.js";

// Please place your seed data file in seed/ directory first

const PREFIX_LENGTH = 30;
const SUFFIX_LENGTH = 30;
const SEED_DIR = "seed";
const THOUSAND = 1000;
const MIN_PREDICT_SEGMENTS = 5;

async function main(fileName: string, bookName: string) {
  // 1
  // 1797780446275
  const now = Date.now();
  const filePath = `./data/${now}`
  // const filePath = `./data/1797868310340`;
  await fs.mkdir(filePath, { recursive: true });
  const seedFilePath = `${SEED_DIR}/${fileName}`;
  const fileContent = await fs.readFile(seedFilePath, "utf-8");
  const segmenter = new Intl.Segmenter("en", {
    granularity: "sentence",
  });
  const sentences = Array.from(
    segmenter.segment(fileContent.trim()),
    ({ segment }) => segment
  );
  const thousandSplittedData = [];
  let currentChunk = "";
  for (const sentence of sentences) {
    if (currentChunk && currentChunk.length + sentence.length > THOUSAND) {
      thousandSplittedData.push(currentChunk);
      currentChunk = sentence;
    } else {
      currentChunk += sentence;
    }
  }
  if (currentChunk) {
    thousandSplittedData.push(currentChunk);
  }
  console.log("Finished splitting data into chunks.", thousandSplittedData.length);
  // 2
  let tree: KnowledgeTree = {
    id: crypto.randomUUID(),
    name: bookName,
    description: bookName,
    type: "topic",
    surprise: "very_low",
    segmentIds: [],
    children: []
  }
  let previousSegment: any = null;
  // 3
  console.time("Processing segments");
  for (const index in thousandSplittedData) {
    console.log("Processing segment index:", index);
    // Process each segment here
    const segment = thousandSplittedData[index];
    if (!segment) {
      continue;
    }
    const numberIndex = isNaN(Number(index)) ? -1 : Number(index);
    let prevText: string = "";
    let predictedText: string = "";
    // if(numberIndex > MIN_PREDICT_SEGMENTS) {
    prevText = thousandSplittedData.slice(
      Math.max(0, numberIndex - MIN_PREDICT_SEGMENTS),
      numberIndex
    ).join(".");
    const predictPrompt = `prevText : ${prevText}
targetLength : ${THOUSAND}

bookName : ${bookName}`
    predictedText = await openAIClient.getResponse(
      predictPrompt,
      PREDICT_NEXT_TEXT_PROMPT,
      false,
      0,
      "gpt-6.2-sol",
      undefined,
      false
    );
    // }
    const treeFilePath = `${filePath}/tree_${index}.json`;
    try {
      await fs.access(treeFilePath);
      const treeString = await fs.readFile(treeFilePath, "utf-8");
      tree = convertToKnowledgeTree(JSON.parse(treeString));
      console.log("File already exists for segment index:", index);
      continue;
    } catch (error) {
      console.log("File does not exist for segment index:", index, "cotinue searching...");
    }
    let currentSegmentAnalysis = null;
    let currentOperationResult: OperationResult | null = null;
    const prompt1 = `## Segment
${segment}`;
    const MAX_RETRY_ON_ANALYSIS = 5;
    console.log("Start Analysis for segment index:", index);
    for (let retry = 0; retry < MAX_RETRY_ON_ANALYSIS; retry++) {
      try {
        const result = await openAIClient.getResponse(prompt1,
          ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN(bookName, PREFIX_LENGTH, SUFFIX_LENGTH),
          false,
        );
        currentSegmentAnalysis = convertSegmentAnalysis(JSON.parse(result), segment);
        break;
      } catch (error) {
        if (retry === MAX_RETRY_ON_ANALYSIS - 1) {
          console.log("Failed to analyze segment after maximum retries:", index);
        }
      }
    }
    if (currentSegmentAnalysis) {
      console.log("End Analysis for segment index:", index);
      const originals = new Map(currentSegmentAnalysis.concepts.map(({ id, original }) => [id, original]));
      // const summaries = await summarizeConceptOriginals(currentSegmentAnalysis.concepts);
      traverseTree(tree, (node) => {
        node.conceptIds?.forEach((id, index) => {
          const original = node.conceptOriginal?.[index];
          // const summary = node.conceptShort?.[index];
          if (original !== undefined) originals.set(id, original);
          // if (summary !== undefined) summaries.set(id, summary);
        });
      });
      const currentSegmentSimplifiedAnalysis = convertSegmentAnalysisWithPrefixSuffix(currentSegmentAnalysis);
      const currentPreviousSegmentSimplifiedAnalysis = previousSegment ? convertSegmentAnalysisWithPrefixSuffix(previousSegment) : null;
      const indexNumber = isNaN(Number(index)) ? 0 : Number(index);
      const maxDepth = indexNumber > 100 ? 3 : 2;
      const shallowTree = convertToKnowledgeTreeWithoutSegmentIds(tree, maxDepth);
      const selectionContext = `## Book Name\n${bookName}\n## Current Segment Analysis\n${JSON.stringify(currentSegmentSimplifiedAnalysis, null, 2)}\n## Previous Segment Summary\n${currentPreviousSegmentSimplifiedAnalysis?.summary ?? ""}`;
      console.log("Start selecting knowledge subtrees for segment index:", index);
      const selectedNodeIds = await selectKnowledgeSubtreeIds([shallowTree], selectionContext, maxDepth);
      const candidateSubtrees = getSelectedKnowledgeSubtreeRoots(tree, selectedNodeIds)
        .map((node) => convertToKnowledgeTreeWithoutSegmentIds(node, maxDepth));
      console.log("Start refining knowledge subtree selection for segment index:", index);
      const finalSelectedNodeIds = await selectKnowledgeSubtreeIds(candidateSubtrees, selectionContext, maxDepth, true);
      const promptTree = selectKnowledgeSubtrees(tree, finalSelectedNodeIds);
      const originalNodeIds = new Map<string, string>();
      traverseTree(promptTree, (node) => {
        const sequentialId = String(originalNodeIds.size + 1);
        originalNodeIds.set(sequentialId, node.id);
        node.id = sequentialId;
      });
      const prompt2 = `## Book Name
${bookName}
## Current Knowledge Tree
${JSON.stringify(promptTree, null, 2)}
## Current Segment Analysis
${JSON.stringify(currentSegmentSimplifiedAnalysis, null, 2)}
## Previous Segment Analysis
${JSON.stringify(currentPreviousSegmentSimplifiedAnalysis, null, 2)}`;
      const MAX_RETRY_ON_TREE_UPDATE = 10;
      console.log("Start updating knowledge tree for segment index:", index);
      for (let retry = 0; retry < MAX_RETRY_ON_TREE_UPDATE; retry++) {
        try {
          const result = await openAIClient.getResponse(prompt2,
            GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN,
            false,
          );
          currentOperationResult = restoreOperationNodeIds(convertOperationResult(JSON.parse(result)), originalNodeIds);
          if (!currentOperationResult) {
            throw new Error("Operation result is null");
          }
          console.log("Operation result for segment index:", index);
          const nextTree = await generateTreeByOperation(
            tree,
            currentOperationResult,
            index,
            predictedText,
            bookName
          );
          traverseTree(nextTree, (node) => {
            if (!node.conceptIds || !node.conceptIds.length) return;
            node.conceptOriginal = node.conceptIds.map((id) => originals.get(id) ?? "not found");
            // node.conceptShort = node.conceptIds.map((id) => summaries.get(id) ?? "not found");
          });
          tree = convertToKnowledgeTree(nextTree);
          break;
        } catch (error) {
          if (retry === MAX_RETRY_ON_TREE_UPDATE - 1) {
            console.log("Failed to update knowledge tree after maximum retries:", index);
          }
        }
      }
      console.log("Finished updating knowledge tree for segment index:", index);
      await fs.writeFile(`${filePath}/tree_${index}.json`, JSON.stringify(tree, null, 2));
      previousSegment = currentSegmentAnalysis;
      console.log("Finished processing segment index:", index);
    }
  }
  console.timeEnd("Processing segments");
}

// const bookName = "On the Birch and Swinnerton-Dyer Conjecture for elliptic curves over Q";
// const fileName = "openai_math_1.txt"
// const bookName = "Build a Large Language Model From Scratch"
// const fileName = "llm.txt"
const bookName = "A C1 Counterexample to the Entropy Conjecture";
const fileName = "openai_math_2.txt";

main(fileName, bookName);
