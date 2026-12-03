$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$application = New-Object -ComObject PowerPoint.Application
try {
  foreach ($name in @('a4', 'a3', 'pattern')) {
    $path = Join-Path $workspace "tmp/team-organogram-export-$name.pptx"
    if (!(Test-Path -LiteralPath $path)) { throw "Missing export: $path" }
    $presentation = $application.Presentations.Open($path, -1, 0, 0)
    try {
      if ($presentation.Slides.Count -ne 1) { throw 'Expected one full organogram slide' }
      $slide = $presentation.Slides.Item(1)
      $textCount = 0
      $edited = $false
      for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
        $shape = $slide.Shapes.Item($i)
        if ($shape.HasTextFrame -eq -1 -and $shape.TextFrame.HasText -eq -1) {
          $textCount++
          if ($shape.TextFrame.TextRange.Text -eq 'MOURA') {
            $shape.TextFrame.TextRange.Text = 'MOURA EDITÁVEL'
            $edited = $true
          }
        }
      }
      if (!$edited -or $textCount -lt 20) { throw 'Native editable text is missing' }
      $editedPath = Join-Path $workspace "tmp/team-organogram-edited-$name.pptx"
      $presentation.SaveCopyAs($editedPath, 24)
      $check = $application.Presentations.Open($editedPath, -1, 0, 0)
      try {
        $texts = @()
        for ($i = 1; $i -le $check.Slides.Item(1).Shapes.Count; $i++) {
          $shape = $check.Slides.Item(1).Shapes.Item($i)
          if ($shape.HasTextFrame -eq -1 -and $shape.TextFrame.HasText -eq -1) { $texts += $shape.TextFrame.TextRange.Text }
        }
        if ($texts -notcontains 'MOURA EDITÁVEL') { throw 'Text edit did not survive save and reopen' }
      } finally { $check.Close() }
      # Render the original label for visual comparison with the HTML export.
      for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
        $shape = $slide.Shapes.Item($i)
        if ($shape.HasTextFrame -eq -1 -and $shape.TextFrame.HasText -eq -1 -and $shape.TextFrame.TextRange.Text -eq 'MOURA EDITÁVEL') { $shape.TextFrame.TextRange.Text = 'MOURA' }
      }
      $width = [int][Math]::Round($presentation.PageSetup.SlideWidth / 72 * 300)
      $height = [int][Math]::Round($presentation.PageSetup.SlideHeight / 72 * 300)
      $slide.Export((Join-Path $workspace "tmp/team-organogram-powerpoint-$name.png"), 'PNG', $width, $height)
      Write-Output "$name opened without repair: $($slide.Shapes.Count) editable shapes, $textCount text boxes, ${width}x${height}; edit/save/reopen passed"
    } finally { $presentation.Close() }
  }
} finally { $application.Quit() }
