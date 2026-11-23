---
layout: post
title:  "Scala one liners"
date:   2015-01-15 21:00:00
categories: scala
comments: true
published: false
---

Just wanted to exercise as I started to learn Scala. Those one liners (problems and solutions) exist, they have been posted a hundred times already.

### Sum elements of list

~~~scala
(1 to 100).sum
~~~

### String exists

Definition of values

~~~scala
val l = "toto"::"tutu"::"titi"::Nil
val check = "titi"
~~~

Evaluation

~~~scala
l.foldLeft(false) { (c,i) => if (c) c else i == check }
~~~

Less code? Using wildcard operator and removing parameters definition. Remember wildcard operators replace each parameter in order and 
each parameter must be used only once

~~~scala
l.foldLeft(false) { _ || check.contains(_) }
~~~

Better? Yes, using <code class="scala">def exists(p: A => Boolean): Boolean</code> available on List type

~~~scala
l.exists(check.contains(_))
~~~

### Filter a list

We want to get the list of student tuples (name,mark) which have passed the exam (mark > 50)

Definition of values

~~~scala
val values = ("Tom",2) :: ("Bob",54) :: ("Jack",37) :: Nil
~~~

Evaluation

~~~scala
val (passed, failed) = values.partition { _._2 > 50 }
~~~

To be continued !
