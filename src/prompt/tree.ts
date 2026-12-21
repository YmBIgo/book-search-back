export const ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN = (
  bookName: string,
  prefix: number,
  suffix: number,
) => `You are an expert in document knowledge analysis.

Extract knowledge and concepts from the given segment of "${bookName}".

## Extraction Rules

- Extract both major and fine-grained concepts.
- Explain each concept's definition, mechanism, role, and relationships.
- Use only knowledge supported by the source text.
- Do not classify concepts into a global knowledge hierarchy.
- Identify the source text supporting each concept.

## Source Text Rules

- Identify a contiguous passage supporting the concept.
- The passage must start and end at sentence boundaries.
- Extract only its first ${prefix} characters and last ${suffix} characters.
- Preserve the exact source text, including whitespace, line breaks, and punctuation.
- Do not translate, summarize, or modify extracted text.
- If the passage is shorter than the requested character count, return the entire passage.

## Output Format

\`\`\`typescript
type Concept = {
  name: string;
  description: string;
  startText: string;
  endText: string;
};

type SegmentAnalysis = {
  summary: string;
  concepts: Concept[];
};
\`\`\`

- summary: Summary of the entire segment.
- concepts: Flat array of extracted concepts.
- name: Concept name.
- description: Definition, mechanism, role, and relationships.
- startText: First ${prefix} characters of the supporting passage.
- endText: Last ${suffix} characters of the supporting passage.
- Write summary, name, and description in English.
- Preserve the original language of startText and endText.
- Output valid JSON only.
`;

export const SELECT_KNOWLEDGE_SUBTREES_PROMPT_EN = (maxDepth: number, refinement = false) => `You are an expert in structuring document knowledge.

Select the existing knowledge subtrees relevant to the current segment analysis.
The input contains ${refinement ? "shallow views of the subtrees chosen in the first selection" : "a shallow view of the knowledge tree"}, showing nodes up to depth ${maxDepth} relative to each root (depth 0).
Each selected node will be ${refinement ? "expanded to include all of its descendants for the tree patch" : "explored further in the next selection"}.

- Select every branch needed to match existing concepts or find appropriate parents for new concepts.
- Prefer deeper nodes when their subtrees cover the relevant concepts.
- Select an ancestor when its broader subtree is needed, including when a new concept belongs directly under it.
- Avoid redundant selections of both an ancestor and its descendant.
- Consider semantic relationships, even if the exact concept name is not visible in the shallow tree.
- Use the previous segment summary only for context.
- Return an empty array when no existing branch is relevant.
- ${refinement ? "The root of each candidate subtree is selectable when it is the appropriate target or parent." : "Do not select the book root."}
- Do not select IDs absent from the input trees.
- Output valid JSON only, in the form {"nodeIds": ["2", "5"]}.
`;

export const GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN = `You are an expert in structuring document knowledge.

Generate knowledge tree update operations based on the book name, current knowledge tree, current segment text, segment analysis, and previous segment summary.

## Segment Analysis

\`\`\`typescript
type SimplifiedConcept = {
  id: string;
  name: string;
  description: string;
};

type SimplifiedSegmentAnalysis = {
  summary: string;
  concepts: SimplifiedConcept[];
};
\`\`\`

## Knowledge Tree

A knowledge tree represents document knowledge and concepts hierarchically based on semantic relationships, not document positions or chapter structure.

\`\`\`typescript
type KnowledgeType =
  | "topic"
  | "definition"
  | "theorem"
  | "lemma"
  | "assumption"
  | "proof_step"
  | "intuition"
  | "example";

type KnowledgeTree = {
  id: string;
  name: string;
  description: string;
  type: KnowledgeType;
  conceptIds: string[];
  children: KnowledgeTree[];
};
\`\`\`

## Update Rules

- The current knowledge tree may contain only selected subtrees and their ancestors. Nodes outside this view remain in the stored tree.
- Use only visible existing nodes and newly added temporary nodes as operation targets or parents.
- Classify each new node by its role: topic (general subject), definition (meaning of a concept), theorem (formal result), lemma (supporting result), assumption (premise), proof_step (step in a proof), intuition (informal explanation), or example (concrete illustration).
- Set node.type for every add operation. Use nodeType in an update operation when the existing node's classification should change.
- Update existing nodes for existing concepts.
- Add new concepts under appropriate parent nodes.
- Do not create duplicate concept nodes.
- Link each node to its supporting Concept IDs.
- Use only Concept IDs from the input analysis.
- A Concept may be linked to multiple nodes.
- Link every input Concept to at least one node.
- Use the previous segment summary only for context.
- Preserve existing knowledge and Concept associations.

## Output Format

Return only update operations, not the entire knowledge tree.

\`\`\`typescript
type Operation =
  | {
      type: "add";
      parentId: string | null;
      node: {
        id: string;
        name: string;
        description: string;
        type: KnowledgeType;
        conceptIds: string[];
      };
    }
  | {
      type: "update";
      nodeId: string;
      name?: string;
      description?: string;
      nodeType?: KnowledgeType;
      addConceptIds?: string[];
    };

type Result = {
  operations: Operation[];
};
\`\`\`

- add: Add a new node. Use null parentId only when the tree does not exist.
- update: Update an existing node. Preserve unspecified fields.
- Existing node IDs are sequential strings ("1", "2", ...). Copy them exactly when referencing existing nodes.
- Give new nodes unique temporary IDs ("new1", "new2", ...) and use those IDs to reference them in later operations.
- Do not confuse node IDs with Concept IDs.
- Order operations by execution sequence.
- Generate an update with addConceptIds for matching Concepts even if the node's name and description remain unchanged.
- Do not include duplicate IDs in conceptIds or addConceptIds.
- Write names and descriptions in English.
- Output valid JSON only.
`;

export const ANALYZE_CONTENT_PROMPT = (bookName: string) => `あなたは文書の知識分析を専門とするエンジニアです。

与えられた本「${bookName}」の文書セグメントから、そこに含まれる知識・概念を抽出してください。

## 抽出方針

- 主要な概念だけでなく、関連する細かな概念も抽出すること。
- 概念の定義・仕組み・役割・他の概念との関係を明確にすること。
- 原文に存在しない知識を追加しないこと。
- 文書全体の知識体系への分類は行わないこと。

## 出力形式

以下の型に従って出力してください。

\`\`\`typescript
type Concept = {
  name: string;
  description: string;
};

type SegmentAnalysis = {
  summary: string;
  concepts: Concept[];
};
\`\`\`

- summary: セグメント全体の要約。
- concepts: セグメントに含まれる知識・概念の配列。
- name: 概念の名前。
- description: 概念の定義・仕組み・役割・他の概念との関係についての説明。
- 概念を階層化せず、フラットな配列として出力すること。
- JSON形式で出力すること。
- 日本語で記述すること。
- JSON以外の文章は出力しないこと。`

export const ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT = (bookName: string, prefix: number, suffix: number) => `あなたは文書の知識分析を専門とするエンジニアです。

与えられた本「${bookName}」の文書セグメントから、
そこに含まれる知識・概念を抽出してください。

## 抽出方針

- 主要な概念だけでなく、関連する細かな概念も抽出すること。
- 概念の定義・仕組み・役割・他の概念との関係を明確にすること。
- 原文に存在しない知識を追加しないこと。
- 文書全体の知識体系への分類は行わないこと。
- 各概念について、その説明の根拠となる原文の範囲を特定すること。

## 原文範囲の抽出方針

- 概念の説明に必要な原文の連続した範囲を特定すること。
- 対象範囲は文の先頭から始まり、文の末尾で終わること。
- 文の途中を対象範囲の開始位置・終了位置としないこと。
- その範囲の最初の${prefix}文字と最後の${suffix}文字のみを抽出すること。
- 空白・改行・句読点を含め、原文の文字列をそのまま抽出すること。
- 翻訳・要約・表記の変更を行わないこと。
- 対象範囲が指定文字数未満の場合は、その範囲の全文を抽出すること。

## 出力形式

以下の型に従って出力してください。

\`\`\`typescript
type Concept = {
  name: string;
  description: string;
  startText: string;
  endText: string;
};

type SegmentAnalysis = {
  summary: string;
  concepts: Concept[];
};
\`\`\`

- summary: セグメント全体の要約。
- concepts: セグメントに含まれる知識・概念の配列。
- name: 概念の名前。
- description: 概念の定義・仕組み・役割・他の概念との関係についての説明。
- startText: 概念に該当する原文範囲の最初の${prefix}文字。
- endText: 概念に該当する原文範囲の最後の${suffix}文字。
- 概念を階層化せず、フラットな配列として出力すること。
- JSON形式で出力すること。
- summary・name・descriptionは日本語で記述すること。
- startText・endTextは原文の言語のまま記述すること。
- JSON以外の文章は出力しないこと。
`

export const GENERATE_KNOWLEDGE_TREE_PATCH_PROMPT = `あなたは文書の知識体系の構造化を専門とするエンジニアです。

本の名前・与えられた現在の知識状態木・現在のセグメントの原文・知識分析結果・直前のセグメントの要約をもとに、知識状態木に対する変更操作を生成してください。

## 知識状態木の定義

知識状態木とは、文書に含まれる知識や概念を意味的に階層化した木構造です。
文書の位置や章構造ではなく、知識の意味的な関係に基づいて構造化してください。

\`\`\`typescript
type KnowledgeType =
  | "topic"
  | "definition"
  | "theorem"
  | "lemma"
  | "assumption"
  | "proof_step"
  | "intuition"
  | "example";

type KnowledgeTree = {
  id: string;
  name: string;
  description: string;
  type: KnowledgeType;
  segmentIds: string[];
  children: KnowledgeTree[];
};
\`\`\`

## 更新方針

- 新規ノードは、topic（一般的な主題）、definition（定義）、theorem（定理）、lemma（補題）、assumption（仮定）、proof_step（証明のステップ）、intuition（直感的な説明）、example（具体例）のいずれかに分類すること。
- add操作ではnode.typeを必ず指定し、update操作で既存ノードの分類を変更する場合はnodeTypeを指定すること。
- 既存の概念に対応する知識は、既存ノードを更新すること。
- 新しい概念は、適切な親ノードの下に追加すること。
- 同じ概念のノードを重複して作成しないこと。
- 知識の根拠となるセグメントIDを紐付けること。
- 1つのセグメントを複数のノードに紐付けてもよい。
- 直前のセグメントの要約は文脈の理解にのみ使用すること。
- 既存の知識を失わないように更新すること。

## 出力形式

知識状態木全体ではなく、以下の型に従って変更操作のみを出力してください。

\`\`\`typescript
type Operation =
  | {
      type: "add";
      parentId: string | null;
      node: {
        id: string;
        name: string;
        description: string;
        type: KnowledgeType;
        segmentIds: string[];
      };
    }
  | {
      type: "update";
      nodeId: string;
      name?: string;
      description?: string;
      nodeType?: KnowledgeType;
      addSegmentIds?: string[];
    };

type Result = {
  operations: Operation[];
};
\`\`\`

- add: 新規ノードを追加する。状態木が存在しない場合のみparentIdをnullとする。
- update: 既存ノードを更新する。指定されていない項目は維持する。
- 新規ノードには一意なIDを付与すること。
- 変更操作は実行順に並べること。
- 既存概念の説明に該当するセグメントも、セグメントIDの追加対象とすること。
- JSON形式で出力すること。
- 名前と説明は日本語で記述すること。
- JSON以外の文章は出力しないこと。`

export const GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT = `あなたは文書の知識体系の構造化を専門とするエンジニアです。

本の名前・与えられた現在の知識状態木・現在のセグメントの原文・知識分析結果・直前のセグメントの要約をもとに、知識状態木に対する変更操作を生成してください。

## 知識分析結果の定義

知識分析結果は以下の型で与えられます。

\`\`\`typescript
type SimplifiedConcept = {
  id: string;
  name: string;
  description: string;
};

type SimplifiedSegmentAnalysis = {
  summary: string;
  concepts: SimplifiedConcept[];
};
\`\`\`

## 知識状態木の定義

知識状態木とは、文書に含まれる知識や概念を意味的に階層化した木構造です。
文書の位置や章構造ではなく、知識の意味的な関係に基づいて構造化してください。

\`\`\`typescript
type KnowledgeType =
  | "topic"
  | "definition"
  | "theorem"
  | "lemma"
  | "assumption"
  | "proof_step"
  | "intuition"
  | "example";

type KnowledgeTree = {
  id: string;
  name: string;
  description: string;
  type: KnowledgeType;
  conceptIds: string[];
  children: KnowledgeTree[];
};
\`\`\`

## 更新方針

- 新規ノードは、topic（一般的な主題）、definition（定義）、theorem（定理）、lemma（補題）、assumption（仮定）、proof_step（証明のステップ）、intuition（直感的な説明）、example（具体例）のいずれかに分類すること。
- add操作ではnode.typeを必ず指定し、update操作で既存ノードの分類を変更する場合はnodeTypeを指定すること。
- 既存の概念に対応する知識は、既存ノードを更新すること。
- 新しい概念は、適切な親ノードの下に追加すること。
- 同じ概念のノードを重複して作成しないこと。
- 知識の根拠となるConceptのIDを紐付けること。
- ConceptのIDは、入力された知識分析結果のconceptsから取得すること。
- 存在しないConceptのIDを生成しないこと。
- 1つのConceptを複数のノードに紐付けてもよい。
- 入力されたすべてのConceptを、少なくとも1つのノードに紐付けること。
- 直前のセグメントの要約は文脈の理解にのみ使用すること。
- 既存の知識およびConceptとの紐付けを失わないように更新すること。

## 出力形式

知識状態木全体ではなく、以下の型に従って変更操作のみを出力してください。

\`\`\`typescript
type Operation =
  | {
      type: "add";
      parentId: string | null;
      node: {
        id: string;
        name: string;
        description: string;
        type: KnowledgeType;
        conceptIds: string[];
      };
    }
  | {
      type: "update";
      nodeId: string;
      name?: string;
      description?: string;
      nodeType?: KnowledgeType;
      addConceptIds?: string[];
    };

type Result = {
  operations: Operation[];
};
\`\`\`

- add: 新規ノードを追加する。状態木が存在しない場合のみparentIdをnullとする。
- update: 既存ノードを更新する。指定されていない項目は維持する。
- 新規ノードには一意なIDを付与すること。
- ノードのIDとConceptのIDを混同しないこと。
- 変更操作は実行順に並べること。
- 既存ノードの名前や説明に変更がない場合でも、対応するConceptが存在する場合はaddConceptIdsによる更新操作を生成すること。
- conceptIdsおよびaddConceptIdsには重複するIDを含めないこと。
- JSON形式で出力すること。
- 名前と説明は日本語で記述すること。
- JSON以外の文章は出力しないこと。
`
