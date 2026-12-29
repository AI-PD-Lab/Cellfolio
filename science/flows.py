"""Flow, graph and membership views derived from tabular observations."""

from collections import Counter, defaultdict
from itertools import combinations
import numpy as np
from core import method, require, series, missing, finite
from plots import PLOTS, LABEL


def register(c, a, select, number, check, vector):
    c.update(
        weightLast=check("Final column is a weight", True),
        reduceCrossings=check("Reduce crossing lines", True),
        endAlign=check("Align terminal nodes", True),
        networkLayout=select("Layout", "spring=Spring|circle=Circle|shell=Concentric|spectral=Spectral"),
        nodeWeight=select(
            "Size by", "degree=Degree|strength=Total magnitude|centrality=Betweenness|fixed=Uniform"
        ),
        nodeColors=select(
            "Color by", "community=Community|component=Connected component|index=Node|single=One color"
        ),
        directedGraph=check("Use directed edges", True),
        memberType=select("Set format", "flags=0 or 1 in every set column|lists=Lists of member IDs"),
        showOutside=check("Count rows outside every set"),
        setSort=select("Sort intersections", "size=Largest first|order=Number of sets|mask=Membership pattern"),
        setCount=number("Maximum intersections", 20, 1, 80, 1),
        keepZeros=check("Include empty intersections"),
        shadeResiduals=check("Color by Pearson residual"),
    )
    a.update(
        sankey="sankey flow chart source target transitions pathways weighted",
        alluvial="alluvial parallel sets flow ribbon attrition transitions strata",
        network_map="network force directed node link interaction graph edges weighted connections centrality",
        chord="circular chord diagram interactions connections ribbons weighted",
        arc_graph="arc diagram network connections circular links adjacency",
        venn="Venn Euler sets overlap intersections two three groups list",
        upset="UpSet chart intersections set memberships multiple overlap lists",
        mosaic="mosaic Marimekko categorical contingency table proportions residuals frequencies",
    )


def sample(name, rng):
    if name == "sankey":
        return ["From", "To", "Count"], [
            ["Site A", "Pool 1", 116],
            ["Site A", "Pool 2", 31],
            ["Site B", "Pool 1", 35],
            ["Site B", "Pool 2", 74],
            ["Site C", "Pool 2", 93],
            ["Site C", "Review", 39],
            ["Pool 1", "Included", 135],
            ["Pool 1", "Review", 16],
            ["Pool 2", "Included", 135],
            ["Pool 2", "Excluded", 63],
            ["Review", "Included", 26],
            ["Review", "Excluded", 29],
        ]
    if name == "alluvial":
        return ["Baseline", "Week 2", "Week 4", "Week 6", "N"], [
            ["High", "High", "High", "High", 17],
            ["High", "High", "Medium", "Medium", 12],
            ["High", "Medium", "Low", "Low", 19],
            ["Medium", "Medium", "Low", "Medium", 11],
            ["Medium", "Low", "Low", "Low", 26],
            ["Low", "Low", "Low", "Low", 32],
            ["Low", "Medium", "Medium", "High", 7],
            ["Low", "Low", "Medium", "Medium", 13],
        ]
    if name in ("chord", "arc_graph", "network_map"):
        return ["Source", "Target", "Strength"], [
            [a, b, w]
            for (a, b), w in zip(
                [
                    "AB",
                    "AC",
                    "AE",
                    "BC",
                    "BD",
                    "BE",
                    "CD",
                    "DE",
                    "DF",
                    "DG",
                    "EH",
                    "FG",
                    "FH",
                    "GH",
                    "GI",
                    "HI",
                    "IJ",
                    "HJ",
                ],
                [3, 4, 2, 7, 5, 4, 9, 3, 2, 5, 1, 3, 6, 9, 6, 4, 2, 6],
            )
        ]
    if name in ("venn", "upset"):
        n = 3 if name == "venn" else 5
        return [["Imaging", "Assay", "Archive", "Model", "Notes"][i] for i in range(n)], [
            [int((idx >> j) & 1) for j in range(n)]
            for idx, size in enumerate(
                [
                    8,
                    27,
                    45,
                    19,
                    32,
                    14,
                    9,
                    36,
                    14,
                    4,
                    2,
                    0,
                    9,
                    0,
                    0,
                    7,
                    9,
                    8,
                    7,
                    0,
                    0,
                    3,
                    5,
                    16,
                    2,
                    0,
                    2,
                    4,
                    2,
                    10,
                    6,
                    31,
                ][: 2**n]
            )
            for _ in range(size)
        ]
    if name == "mosaic":
        return ["Cohort", "Low", "Medium", "High"], [
            ["A", 30, 60, 8],
            ["B", 14, 57, 51],
            ["C", 7, 11, 44],
            ["D", 12, 4, 10],
        ]
    return None


def edges(a):
    first, last, *weight = a.complete(text=[0, 1])
    values = weight[0] if weight else np.ones(len(first))
    require(np.min(values) > 0, "Use positive link weights or omit the weight column.")
    out = Counter()
    for u, v, w in zip(first, last, values):
        require(u != v, "Use different start and end nodes for each edge.")
        out[(u, v)] += w
        require(len(out) <= 1600, "Limit the number of unique connections to 1,600.")
    return out


@method(
    "sankey",
    "Sankey diagram",
    PLOTS,
    "edges",
    "Source, target and optional positive weight. Use an acyclic network. Duplicate links are added.",
    ["reduceCrossings", "endAlign"],
    2,
    3,
)
@method(
    "alluvial",
    "Alluvial diagram",
    PLOTS,
    "paths",
    "One categorical column per stage, at least two stages. The final column may contain counts. Each row describes a route.",
    ["weightLast", "reduceCrossings"],
    2,
    13,
)
def flow(a):
    import networkx as nx

    path = a.key == "alluvial"
    names = []
    if path:
        k = a.k - int(a.opt("weightLast", True))
        require(2 <= k <= 12, "Select two to twelve stages. Untick the final weight if each row counts once.")
        data = a.complete(text=range(k))
        weights = data[k] if k < a.k else np.ones(len(data[0]))
        require(np.min(weights) > 0, "Enter positive frequencies in the final column.")
        connections = Counter()
        names = a.names[:k]
        for row in zip(*data[:k], weights):
            for i in range(k - 1):
                connections[((i, row[i]), (i + 1, row[i + 1]))] += row[-1]
                require(len(connections) <= 320, "Use at most 320 distinct transitions.")
    else:
        connections = edges(a)
        require(len(connections) <= 320, "Use at most 320 distinct flows.")
    graph = nx.DiGraph()
    graph.add_weighted_edges_from([(u, v, w) for (u, v), w in connections.items()])
    require(graph.number_of_nodes() <= 120, "Use at most 120 nodes.")
    require(
        nx.is_directed_acyclic_graph(graph),
        "Sankey flows cannot contain cycles. Try the network graph instead.",
    )
    pos = {key: i for i, stage in enumerate(nx.topological_generations(graph)) for key in stage}
    width = 1 + max(pos.values())
    require(width <= 12, "Reduce the flow to twelve stages.")
    if not path and a.opt("endAlign", True):
        for u in graph:
            if graph.out_degree(u) == 0:
                pos[u] = width - 1
    nodes = []
    links = []
    groups = [[] for _ in range(width)]

    def node(level, title, value, virtual=False):
        j = len(nodes)
        groups[level].append(j)
        nodes.append([level, len(groups[level]) - 1, value, int(virtual), str(title)])
        return j

    ids = {}
    node_table = []
    for u in graph:
        title = u[1] if path else u
        lo = graph.in_degree(u, weight="weight")
        hi = graph.out_degree(u, weight="weight")
        ids[u] = node(pos[u], title, max(lo, hi))
        node_table.append([names[pos[u]] if path else pos[u] + 1, title, lo, hi, lo - hi])
    for (u, v), weight in connections.items():
        prev = ids[u]
        for step in range(pos[u] + 1, pos[v] + 1):
            nxt = ids[v] if step == pos[v] else node(step, "", weight, True)
            links.append([prev, nxt, weight, ids[u], ids[v]])
            prev = nxt
    require(
        len(nodes) <= 440 and max(map(len, groups)) <= 60,
        "Too many flow crossings. Simplify the network or align fewer terminal nodes.",
    )
    if a.opt("reduceCrossings", True):
        incoming = defaultdict(list)
        outgoing = defaultdict(list)
        for src, dst, w, _, _ in links:
            incoming[dst].append((src, w))
            outgoing[src].append((dst, w))
        center = {}

        def locate(group):
            h = sum(nodes[i][2] for i in group)
            p = 0
            for i in group:
                v = nodes[i][2] / h
                center[i] = p + 0.5 * v
                p += v

        for g in groups:
            locate(g)
        for turn in range(10):
            neighbors = incoming if turn % 2 == 0 else outgoing
            for group in groups[1:] if turn % 2 == 0 else reversed(groups[:-1]):

                def bary(i):
                    adj = neighbors[i]
                    return sum(w * center[j] for j, w in adj) / sum(w for j, w in adj) if adj else center[i]

                group.sort(key=bary)
                locate(group)
                for j, i in enumerate(group):
                    nodes[i][1] = j
    a.table("Flow balance", ["Stage", "Category", "In", "Out", "In − out"], node_table)
    if path:
        a.table(
            "Transitions",
            ["From stage", "From", "To stage", "To", "Weight"],
            [[names[u[0]], u[1], names[v[0]], v[1], w] for (u, v), w in connections.items()],
        )
        a.note(
            "Ribbons aggregate adjacent stages. They do not identify individual trajectories through an intermediate category."
        )
    else:
        a.table("Flows", ["Source", "Target", "Weight"], [[u, v, w] for (u, v), w in connections.items()])
    a.plot(
        "Transitions" if path else "Flow balance",
        "",
        "",
        [
            series("Nodes", "riverNode", *np.array([v[:4] for v in nodes]).T, labels=[v[-1] for v in nodes]),
            series("Links", "riverLink", *np.array(links).T),
        ],
        categories=names,
        legend=False,
    )
    a.note(
        "Ribbon width encodes total weight. Node height uses the greater of incoming and outgoing totals. Blank portions indicate a difference in those totals."
    )


@method(
    "network_map",
    "Network graph",
    PLOTS,
    "edges",
    "Source, target and optional positive weight. Connections are aggregated. Positions reflect the chosen drawing layout.",
    ["directedGraph", "networkLayout", "nodeWeight", "nodeColors", "seed"],
    2,
    3,
)
@method(
    "arc_graph",
    "Arc diagram",
    PLOTS,
    "edges",
    "Source, target and optional positive weight. Nodes appear in input order.",
    ["directedGraph", "nodeWeight", "nodeColors"],
    2,
    3,
)
@method(
    "chord",
    "Chord diagram",
    PLOTS,
    "edges",
    "Two connected nodes and an optional positive amount. The undirected chord width encodes the aggregated amount.",
    ["nodeColors"],
    2,
    3,
)
def network(a):
    import networkx as nx

    raw = edges(a)
    directed = a.key != "chord" and a.opt("directedGraph", True)
    graph = nx.DiGraph() if directed else nx.Graph()
    for (u, v), w in raw.items():
        prior = graph.get_edge_data(u, v, {}).get("weight", 0)
        graph.add_edge(u, v, weight=prior + w)
    limit = {"network_map": 160, "arc_graph": 60, "chord": 50}[a.key]
    n = len(graph)
    require(n <= limit and graph.number_of_edges() <= 800, f"Use up to {limit} nodes and 800 edges.")
    labels = list(graph)
    ix = {u: i for i, u in enumerate(labels)}
    graph2 = nx.Graph()
    for u, v, d in graph.edges(data=True):
        prior = graph2.get_edge_data(u, v, {}).get("weight", 0)
        graph2.add_edge(u, v, weight=prior + d["weight"])
    mode = a.opt("nodeColors", "community")
    sets = list(nx.connected_components(graph2))
    if mode == "community":
        grouping = nx.community.greedy_modularity_communities(graph2, weight="weight")
    elif mode == "component":
        grouping = sets
    elif mode == "index":
        grouping = [[u] for u in labels]
    else:
        grouping = [labels]
    groups = {u: g for g, items in enumerate(grouping) for u in items}
    layout = a.opt("networkLayout", "circle" if a.key != "network_map" else "spring")
    if layout == "spring":
        pos = nx.spring_layout(graph, seed=a.seed, weight="weight", iterations=100)
    elif layout == "circle":
        pos = nx.circular_layout(graph)
    elif layout == "spectral":
        pos = nx.spectral_layout(graph2)
    else:
        pos = nx.shell_layout(
            graph,
            nlist=[sorted(s, key=ix.get) for s in grouping[:10]]
            + [sorted((v for s in grouping[10:] for v in s), key=ix.get)]
            if len(grouping) > 10
            else [sorted(s, key=ix.get) for s in grouping],
        )
    metric = a.opt("nodeWeight", "degree")
    centrality = nx.betweenness_centrality(graph, normalized=True, weight=None)
    parts = {u: i for i, s in enumerate(sets) for u in s}
    values = []
    metrics = []
    for i, k in enumerate(labels):
        degree = graph.degree(k)
        weight = graph.degree(k, weight="weight")
        w = {"degree": degree, "strength": weight, "centrality": centrality[k], "fixed": 1}[metric]
        values.append([*pos[k], w, groups[k]])
        metrics.append([k, degree, weight, centrality[k], parts[k] + 1, groups[k] + 1, *pos[k]])
    connections = [[ix[u], ix[v], d["weight"], int(directed)] for u, v, d in graph.edges(data=True)]
    a.table(
        "Node measures",
        ["Node", "Degree", "Strength", "Betweenness", "Component", "Color group", "Layout x", "Layout y"],
        metrics,
    )
    a.table(
        "Connections", ["Source", "Target", "Weight"], [[labels[u], labels[v], w] for u, v, w, _ in connections]
    )
    shape = {"network_map": "nodeMap", "arc_graph": "nodeArc", "chord": "nodeChord"}[a.key]
    a.plot(
        a.meta["title"],
        "",
        "",
        [
            series("Nodes", shape, *np.array(values).T, labels=labels),
            series("Connections", "nodeLink", *np.array(connections).T),
        ],
        legend=False,
        equal=layout in ("circle", "shell") and a.key == "network_map",
    )
    if a.key == "network_map":
        adj = nx.to_numpy_array(graph, nodelist=labels)
        yy, xx = np.indices(adj.shape)
        a.plot(
            "Adjacency matrix",
            "Target",
            "Source",
            [series("Weight", "heat", xx.ravel(), yy.ravel(), adj.ravel())],
            categories=labels,
            rowLabels=labels,
            legend=False,
            domain=[0, float(adj.max())],
        )
    a.note(
        "Degree counts incident edges. Strength sums their weights. Betweenness uses unweighted shortest paths. Components ignore direction. Layout coordinates are for drawing."
    )
    if mode == "community":
        a.note(
            "Colors show greedy modularity communities of the undirected graph with edge weights added across directions."
        )


@method(
    "venn",
    "Venn diagram",
    PLOTS,
    "sets",
    "Two or three sets. Use binary membership columns or separate lists of identifiers. Counts in the diagram are exact disjoint regions.",
    ["memberType", "showOutside"],
    2,
    3,
)
@method(
    "upset",
    "UpSet plot",
    PLOTS,
    "sets",
    "Two to twelve sets. Each row gives binary membership, or use one list of identifiers per column. Intersections are exclusive.",
    ["memberType", "showOutside", "setSort", "setCount", "keepZeros"],
    2,
    12,
)
def membership(a):
    k = a.k
    lists = a.opt("memberType", "flags") == "lists"
    if lists:
        by_id = defaultdict(int)
        for row in a.rows:
            for j, item in enumerate(row):
                if not missing(item):
                    by_id[str(item).strip()] |= 1 << j
        counts = Counter(by_id.values())
        a.note(
            "Each distinct nonblank identifier is counted once per set. Identifiers are case sensitive. The number outside all sets is unknown."
        )
    else:
        counts = Counter()
        for i, row in enumerate(a.rows):
            require(
                not any(missing(z) for z in row),
                f"Fill every membership in row {i + 1} with 0 or 1, or switch to lists of IDs.",
            )
            values = [finite(z) for z in row]
            require(
                set(values) <= {0.0, 1.0},
                "Membership columns accept only zeros and ones. For IDs, choose lists instead.",
            )
            counts[sum(1 << j for j, z in enumerate(values) if z)] += 1
    outside = bool(a.opt("showOutside", False)) and not lists
    require(sum(v for key, v in counts.items() if key) > 0, "Include at least one member in a set.")
    totals = [sum(n for mask, n in counts.items() if mask & (1 << i)) for i in range(k)]
    combinations_ = [
        (i, counts[i])
        for i in range(0 if outside else 1, 1 << k)
        if counts[i] or (a.key == "venn" or a.opt("keepZeros", False))
    ]
    order = a.opt("setSort", "size")
    if order == "size":
        combinations_.sort(key=lambda row: (-row[1], row[0]))
    elif order == "order":
        combinations_.sort(key=lambda row: (-row[0].bit_count(), -row[1], row[0]))
    a.table("Sets", ["Set", "Members"], zip(a.names, totals))
    a.table(
        "Exclusive intersections",
        [*a.names, "Count"],
        [[*[int(bool(mask & (1 << j))) for j in range(k)], n] for mask, n in combinations_],
    )
    pair = []
    for i, j in combinations(range(k), 2):
        common = sum(n for mask, n in counts.items() if mask & (1 << i) and mask & (1 << j))
        union = totals[i] + totals[j] - common
        pair.append([a.names[i], a.names[j], common, union, common / union if union else None])
    a.table("Pairwise overlap", ["Set A", "Set B", "In both", "In either", "Jaccard index"], pair)
    limit = a.int("setCount", 20, 1, 80)
    if len(combinations_) > limit:
        a.note(f"The plot displays {limit} of {len(combinations_)} intersections. Totals include all members.")
    a.plot(
        "Set intersections" if a.key == "upset" else "Set overlap",
        "",
        "",
        [
            series(
                "Exclusive count",
                "setVenn" if a.key == "venn" else "setColumns",
                *np.array(combinations_[:limit]).T,
            ),
            series("Set totals", "setTotals", np.arange(k), totals),
        ],
        categories=a.names,
        legend=False,
    )
    a.note(
        "Filled intersections show exact membership combinations. Pairwise overlap also includes members of other sets."
    )
    if a.key == "venn":
        a.note("Circle areas are schematic and do not encode counts.")
    if not lists and counts[0] and not outside:
        a.note(f"Excluded {counts[0]} rows outside all sets.")


@method(
    "mosaic",
    "Mosaic plot",
    PLOTS,
    "categories",
    LABEL
    + " Use nonnegative frequencies. Column widths represent row totals and heights represent the corresponding proportions.",
    ["shadeResiduals"],
    3,
    31,
)
def mosaic(a):
    names, *values = a.complete(text=[0], minimum=2)
    x = np.array(values).T
    require(len(names) <= 50 and len(set(names)) == len(names), "Use at most 50 distinct groups.")
    require(
        np.all(x >= 0) and np.all(x.sum(0) > 0) and np.all(x.sum(1) > 0),
        "Use nonnegative amounts with positive row and column totals.",
    )
    exp = np.outer(x.sum(1), x.sum(0)) / x.sum()
    resid = (x - exp) / np.sqrt(exp)
    a.table("Expected frequencies", a.names, zip(names, *exp.T))
    a.table("Pearson residuals", a.names, zip(names, *resid.T))
    shape = "mosaicResid" if a.opt("shadeResiduals", True) else "mosaicRaw"
    a.plot(
        "Mosaic plot",
        "",
        "",
        [
            series(label, shape, np.arange(len(names)), y, r, paint=i)
            for i, (label, y, r) in enumerate(zip(a.names[1:], x.T, resid.T))
        ],
        categories=names,
        legend=shape == "mosaicRaw",
    )
    a.note(
        "Tile area encodes observed frequency. Expected frequencies assume independence. Residuals are descriptive and are not p values."
    )
