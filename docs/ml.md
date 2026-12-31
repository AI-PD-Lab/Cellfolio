# Drawing machine learning figures

Open **Icons** and select **ML icons** at the top. Switch back to **Bio icons** at any time without losing your search. Search for an object by name or filter the gallery by topic. The 342 illustrations include 315 original Cellfolio SVGs and 27 existing Bioicons entries. The 297 **Block** presets are editable text labels. A preset and a drawing can describe the same operation.

## Build a figure

1. Choose **Templates** in the ML library. For a branched architecture, try [U-Net](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/unet.cfpack), [LoRA](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/lora.cfpack), [mixture of experts](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/moe.cfpack) or [a residual block](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/residual.cfpack). Open a downloaded example with **File → Open project**.
2. Select a stage and ungroup it to edit individual shapes and text. With **Block**, enter a label, dimensions and a stack depth of 1–8. Type any name you need. Use **Network** for 2–8 fully connected layers of 1–12 nodes each. The edges follow neurons when you move them after ungrouping.
3. For an attention diagram, start with [scaled dot-product attention](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/dot-attention.cfpack). Follow the values along the lower path. Replace the optional mask with a causal or padding mask from the library. To show how attention fits into a model, open the [Transformer encoder](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/transformer.cfpack) or [Vision Transformer](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/vit.cfpack).
4. **Save project file** keeps the elements editable. Export SVG for a manuscript or PNG for a slide. These schematics use illustrative dimensions and omit implementation details. Check the arrows, tensor sizes and parameter labels against your own model.

![Model block editor with an output projection, a dimension label and three stacked layers](images/ml-block.png)

Other examples cover [image and text encoders](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/clip.cfpack), [diffusion](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/diffusion.cfpack), [CNNs](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/cnn.cfpack), [autoencoders](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/autoencoder.cfpack), [graph networks](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/gnn.cfpack), [protein representations](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/protein-ml.cfpack), [retrieval](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/rag.cfpack) and [model development](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/ml-training.cfpack).

## Choose a block style

Open **Icons → ML icons → Block style** or right-click a selected rectangle. **Paper** uses square, white blocks with colored outlines and leaves the space behind workflow icons clear. **Solid color** uses saturated fills. Enable **One color** and choose a swatch to give every targeted block the same fill. Grouped labels switch to black or white for legibility. **Light color** retains the earlier palette. **Soft tint** uses pale fills with colored edges. **No box** hides both the fill and border while keeping the labels and illustrations in place. Choose a corner shape and a border weight in the live preview.

Apply a style to selected rectangles, all unlocked model boxes in the figure or future blocks and templates. **Use for new blocks and templates** remembers the choice on this device. Undo reverses changes to the canvas. You can change the default independently at any time.

![Solid color preview with a switch for one custom color](images/ml-solid-settings.png)

Open the [solid U-Net example](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/solid-blocks.cfpack) to see distinct colors for encoding, the bottleneck and decoding. To reuse the artwork in another document, select the blocks and save a [layered drawing](illustration.md#layered-drawings).

## Plot your own values

The [evaluation example](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/ml/model-metrics.cfpack) uses synthetic data. Right-click a chart and choose **Edit chart data**. Paste a table with a header row or load a simple CSV or TSV file under 150 KB. Use a decimal point and avoid embedded delimiters in labels. Data is stored with the figure.

| Chart | First column | Numeric columns | Rows |
| --- | --- | --- | --- |
| Line or scatter | Numeric x | 1–4 | 2–500 |
| Grouped bar | Category | 1–4 | 1–20 |
| Matrix | Row label | 1–12 | 1–12 |

For a learning curve, paste the following example into **Icons → ML icons → Chart**. The x positions reflect the numeric distances between epochs. Lines connect rows in input order.

```csv
Epoch,Training,Validation
1,0.94,1.02
2,0.65,0.74
4,0.32,0.49
8,0.15,0.57
```

For a confusion matrix, use the actual classes as row labels and predicted classes as column headings. Enter the counts or proportions you want to display. The color scale spans the supplied values. Cellfolio does not normalize the rows or calculate model metrics.

## Paper references

These figures informed the choice of pieces and layouts. The library uses original illustrations and simplified examples. The papers retain their own artwork.

| Paper and figure | Components to look for in Cellfolio |
| --- | --- |
| [Attention Is All You Need, Fig. 2](https://arxiv.org/pdf/1706.03762) | Query, key and value paths, scaling, masking and multiple heads |
| [BERT, Fig. 1](https://arxiv.org/pdf/1810.04805) | Special tokens and the encoder |
| [An Image is Worth 16×16 Words, Fig. 1](https://arxiv.org/pdf/2010.11929) | Patch projection, class token and position embeddings |
| [Swin Transformer, Figs. 2–3](https://arxiv.org/pdf/2103.14030) | Shifted windows, window attention and patch merging |
| [Masked Autoencoders, Fig. 1](https://arxiv.org/pdf/2111.06377) | Masked patches and reconstruction |
| [U-Net, Fig. 1](https://arxiv.org/pdf/1505.04597) | Feature volumes, skip paths, downsampling and upsampling |
| [Deep Residual Learning, Fig. 2](https://arxiv.org/pdf/1512.03385) | Identity path and residual addition |
| [DenseNet, Fig. 1](https://arxiv.org/pdf/1608.06993) | Feature reuse and channel concatenation |
| [DETR, Fig. 1](https://arxiv.org/pdf/2005.12872) | Image features and object detection |
| [Graph Convolutional Networks, Fig. 1](https://arxiv.org/pdf/1609.02907) | Graph inputs, node features and neighbors |
| [Graph Attention Networks, Fig. 1](https://arxiv.org/pdf/1710.10903) | Attention over a local neighborhood |
| [Neural Message Passing, Fig. 1](https://arxiv.org/pdf/1704.01212) | Molecular graphs, message passing and graph readout |
| [SimCLR, Fig. 2](https://arxiv.org/pdf/2002.05709) | Augmentation, paired views and projection heads |
| [CLIP, Fig. 1](https://arxiv.org/pdf/2103.00020) | Image and text encoders, pairwise similarities |
| [Denoising Diffusion Probabilistic Models, Fig. 2](https://arxiv.org/pdf/2006.11239) | Forward noise and reverse denoising stages |
| [LoRA, Fig. 1](https://arxiv.org/pdf/2106.09685) | Frozen weights, low-rank projections and addition |
| [Sparsely-Gated Mixture-of-Experts, Fig. 1](https://arxiv.org/pdf/1701.06538) | Routing and parallel experts |
| [Mamba, Fig. 3](https://arxiv.org/pdf/2312.00752) | Selective state space and gating |
| [Retrieval-Augmented Generation, Fig. 1](https://arxiv.org/pdf/2005.11401) | Query encoder, retrieved passages and generation |

## Use the artwork outside Cellfolio

From the repository root, run `node scripts/export-ml.mjs`. Open `output/Cellfolio-ML/index.html` to search the original drawings offline. The SVGs are grouped into 14 folders. Keep the folders beside the index when moving the gallery.
