// Adobe Illustrator Script

// Function to delete all swatches except "Layout Guide"
function deleteSwatches() {
    var swatches = app.activeDocument.swatches;
    for (var i = swatches.length - 1; i >= 0; i--) {
        if (swatches[i].name !== "Layout Guide") {
            swatches[i].remove();
        }
    }
}

// Function to select and group specific stroke colors and move to "Layout Guide" layer
function moveStrokesToLayoutGuide() {
    var doc = app.activeDocument;
    var layoutGuideLayer = doc.layers.getByName("Layout Guide");
    var layoutGuideSwatch = doc.swatches.getByName("Layout Guide").color;
    var itemsToMove = [];

    for (var i = 0; i < doc.pathItems.length; i++) {
        var pathItem = doc.pathItems[i];
        if ((pathItem.strokeColor.cyan == 0 && pathItem.strokeColor.magenta == 0 && pathItem.strokeColor.yellow == 0 && pathItem.strokeColor.black == 100) ||
            (pathItem.strokeColor.cyan == 0 && pathItem.strokeColor.magenta == 100 && pathItem.strokeColor.yellow == 100 && pathItem.strokeColor.black == 0)) {
            pathItem.strokeColor = layoutGuideSwatch;
            pathItem.strokeOverprint = true;
            itemsToMove.push(pathItem);
        }
    }

    var group = layoutGuideLayer.groupItems.add();
    for (var j = 0; j < itemsToMove.length; j++) {
        itemsToMove[j].moveToBeginning(group);
    }
}



/***** Helpers *****/

// Create or fetch a layer by name
function getOrCreateLayer(doc, layerName) {
    var layer;
    try {
        layer = doc.layers.getByName(layerName);
    } catch (e) {
        layer = doc.layers.add();
        layer.name = layerName;
    }
    return layer;
}

// Create CMYKColor instance
function createCMYKColor(c, m, y, k) {
    var col = new CMYKColor();
    col.cyan = c; col.magenta = m; col.yellow = y; col.black = k;
    return col;
}

// Create or fetch a swatch by name (Spot with CMYK payload)
function getOrCreateCMYKSwatch(doc, swatchName, c, m, y, k) {
    var sw;
    try {
        sw = doc.swatches.getByName(swatchName);
    } catch (e) {
        var spot = doc.spots.add();
        spot.name = swatchName;
        spot.colorType = ColorModel.SPOT;
        spot.color = createCMYKColor(c, m, y, k);
        sw = doc.swatches.getByName(swatchName);
    }
    return sw;
}

// True if color is CMYK or a Spot whose base is CMYK
function isCMYKColor(col) {
    if (!col) return false;
    if (col.typename === "SpotColor") {
        return col.spot && col.spot.color && col.spot.color.typename === "CMYKColor";
    }
    return col.typename === "CMYKColor";
}

// Extract CMYK components from CMYKColor or SpotColor(CMYK)
function getCMYKComponents(col) {
    if (!col) return null;
    if (col.typename === "SpotColor" && col.spot && col.spot.color && col.spot.color.typename === "CMYKColor") {
        var base = col.spot.color;
        return { c: base.cyan, m: base.magenta, y: base.yellow, k: base.black };
    }
    if (col.typename === "CMYKColor") {
        return { c: col.cyan, m: col.magenta, y: col.yellow, k: col.black };
    }
    return null;
}

// Exact CMYK match
function cmykEquals(col, c, m, y, k) {
    var comps = getCMYKComponents(col);
    if (!comps) return false;
    return comps.c == c && comps.m == m && comps.y == y && comps.k == k;
}

// Check any locked/hidden ancestor (layer/group)
function hasLockedOrHiddenAncestor(item) {
    var p = item;
    while (p) {
        if (p.locked === true) return true;
        if (p.visible === false) return true;
        p = p.parent && p.parent !== app.activeDocument ? p.parent : null;
    }
    return false;
}

// Safe move into group at beginning
function moveIntoGroupAtBeginning(item, group) {
    item.move(group, ElementPlacement.PLACEATBEGINNING);
}

/***** Fixed moveStrokesToDims() *****/

function moveStrokesToDims() {
    var doc = app.activeDocument;

    // Ensure Dims is present & usable
    var dimsLayer = getOrCreateLayer(doc, "Dims");
    dimsLayer.locked = false;
    dimsLayer.visible = true;

    // Use Layout Guide swatch color as in your workflow
    var layoutGuideSwatch = getOrCreateCMYKSwatch(doc, "Layout Guide", 0, 100, 0, 0);
    var layoutGuideColor = layoutGuideSwatch.color;

    var itemsToMove = [];

    var total = doc.pathItems.length;
    var considered = 0, matched = 0, skippedLocked = 0, skippedNoStroke = 0, skippedColorType = 0, errorsInScan = 0;

    // Set tolerance if your values aren't exact (e.g., 99.9)
    var USE_TOL = false;
    var TOL = 1;
    function cmykEqualsTol(col, c, m, y, k, tol) {
        var comps = getCMYKComponents(col);
        if (!comps) return false;
        function eq(a, b) { return Math.abs(a - b) <= tol; }
        return eq(comps.c, c) && eq(comps.m, m) && eq(comps.y, y) && eq(comps.k, k);
    }

    for (var k = 0; k < total; k++) {
        var p = doc.pathItems[k];
        try {
            if (!p.stroked) { skippedNoStroke++; continue; }
            if (hasLockedOrHiddenAncestor(p)) { skippedLocked++; continue; }

            var sc = p.strokeColor;
            var isCMYKish = isCMYKColor(sc);
            if (!isCMYKish) { skippedColorType++; continue; }

            considered++;

            // Targets: 100C/30M/0Y/0K OR 100C/0M/100Y/50K
            var isTarget = USE_TOL
                ? (cmykEqualsTol(sc, 100, 30, 0, 0, TOL) || cmykEqualsTol(sc, 100, 0, 100, 50, TOL))
                : (cmykEquals(sc, 100, 30, 0, 0) || cmykEquals(sc, 100, 0, 100, 50));

            if (isTarget) {
                // Recolor guarded
                try {
                    p.strokeColor = layoutGuideColor;
                    p.strokeOverprint = true;
                } catch (recolorErr) {
                    // continue even if recolor fails
                }
                itemsToMove.push(p);
                matched++;
            }
        } catch (scanErr) {
            errorsInScan++;
        }
    }

    if (itemsToMove.length > 0) {
        var group2 = dimsLayer.groupItems.add();
        var moved = 0, moveErrors = 0;

        for (var i = 0; i < itemsToMove.length; i++) {
            try {
                moveIntoGroupAtBeginning(itemsToMove[i], group2);
                moved++;
            } catch (moveErr) {
                moveErrors++;
            }
        }

        // Console summary
        $.writeln("[moveStrokesToDims] total=" + total +
                  " considered=" + considered +
                  " matched=" + matched +
                  " moved=" + moved +
                  " skippedNoStroke=" + skippedNoStroke +
                  " skippedLockedOrHidden=" + skippedLocked +
                  " skippedColorType=" + skippedColorType +
                  " scanErrors=" + errorsInScan +
                  " moveErrors=" + moveErrors);
    } else {
        $.writeln("[moveStrokesToDims] No items matched. total=" + total +
                  " skippedNoStroke=" + skippedNoStroke +
                  " skippedLockedOrHidden=" + skippedLocked +
                  " skippedColorType=" + skippedColorType +
                  " scanErrors=" + errorsInScan);
    }
}


// Function to select and move specific fill colors to "Dims" layer
function moveFillsToDims() {
    var doc = app.activeDocument;
    var dimsLayer = doc.layers.getByName("Dims");
    var layoutGuideSwatch = doc.swatches.getByName("Layout Guide").color;
    var itemsToMove = [];

    for (var i = 0; i < doc.pathItems.length; i++) {
        var pathItem = doc.pathItems[i];
        if (pathItem.fillColor.cyan == 100 && pathItem.fillColor.magenta == 30 && pathItem.fillColor.yellow == 0 && pathItem.fillColor.black == 0) {
            pathItem.fillColor = layoutGuideSwatch;
            pathItem.fillOverprint = true;
            itemsToMove.push(pathItem);
        }
    }

    var group = dimsLayer.groupItems.add();
    for (var j = 0; j < itemsToMove.length; j++) {
        itemsToMove[j].moveToBeginning(group);
    }
}

// Function to group all items on the "Dims" layer
function groupDimsLayer() {
    var doc = app.activeDocument;
    var dimsLayer = doc.layers.getByName("Dims");
    var itemsToGroup = [];

    for (var i = 0; i < dimsLayer.pageItems.length; i++) {
        itemsToGroup.push(dimsLayer.pageItems[i]);
    }

    var group = dimsLayer.groupItems.add();
    for (var j = 0; j < itemsToGroup.length; j++) {
        itemsToGroup[j].moveToBeginning(group);
    }
}

// Run the functions
deleteSwatches();
moveStrokesToLayoutGuide();
moveFillsToDims();
moveStrokesToDims();
groupDimsLayer();