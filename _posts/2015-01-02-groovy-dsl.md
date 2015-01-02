---
layout: post
title:  "Writing a Domain Specific Language in Groovy"
date:   2015-01-02 19:00:00
categories: groovy dsl
comments: true
---

## Context

Back to Groovy with a sample *Domain Specific Language* (DSL) to demonstrate how Groovy is a good fit for building these kinds of mini-langagues, specifically designed to solve a particular problem.

DSLs are particularly good to solve business requirements in a scope: they are a vector of communication and can be seen as a concrete artefact teams are building together to materialize a specification. For example, when a business analyst and a developper have to work on a problem, having each one writing his own functional/technical spec raises problems we all know: de-sync, never up-to-date... Having a language that gather both functional and technical aspects is a goal of DSLs.

It can also be a choice to open application configuration or behaviour to users (think about software configuration from vendors): instead of taking the traditional properties files/DB properties/... configuration option, why not let a bigger and more flexible entry point open? Writing mini languages for such purpose can give application implementors a self-documenting, easy to understand and powerful way to configure and manage an application.

On a more general perspective, exposing a DSL instead of a classic API can help developers understand interfaces and drive them with best usage and practices.

## Sample

Let's take a basic use case: a car insurance policy vendor needs to rate customers to determine level of risk, and thus the price of the policy.

What we want to achieve: define risk assessment questions that take a risk score as parameter, in a natural language style so one can easily write a set of rules.
A basic script using the resulting DSL may be:

```groovy
def r = new RiskResult()

RiskDSL.assess(customer) { 

   useScale 0..100

   car {
      usesPetrolOrDiesel { plus 10 }
      isGreen { minus 5 }
      isMoreThan10years { minus 10 }
      isSuperCar { plus 50  }
   }

   driver {
      neverHadClaims { minus 25 }      
   }

   insurance {
      ensureDamagesToTheVehicle	{ plus 20 }
   }
   
   compute()
}

```

How to achieve this? First, we define our bean. Customer will be passed as argument to the script (<code>customer</code> variable). Here is an over-simplified version

```groovy
class Customer {

  String name
  boolean usesPetrolCar, usesDieselCar, usesGreenCar, usesOldCar, usesSuperCar
  
  [...]
}
```

Now the main piece, the DSL itself

```groovy
class RiskDSL {
  
  Customer customer
  def scale = []
  def score = 0
  
  def static assess(customer, closure) {
    RiskDSL rdsl = new RiskDSL()
    rdsl.customer = cpty
    closure.delegate = rdsl
    closure()
  }
  
  def useScale(def scale) {
    this.scale = scale
  }
  
  def plus(def toAdd) {
    result+toAdd
  }
  
  def minus(def toSub) {
    result-toSub
  }
  
  def evaluateRiskClosure(clo) { 
    clo.call() 
  }
  
  def car(clo) { 
    evaluateRiskClosure(clo) 
  }
  
  def usesPetrolOrDiesel(clo) {
    if (customer.usesPetrol || customer.usesDiesel)
    	evaluateRiskClosure(clo) 
  }

  def isGreen(clo) { 
    if (customer.usesGreenCar)
    	evaluateRiskClosure(clo) 
  }
  
  def isMoreThan10years(clo) {
    if (customer.usesOldCar)
      evaluateRiskClosure(clo) 
  }

  //[...]
  //All evaluations skipped, follow examples above
  
  def compute(res) {
    score = score > scale.last() ? scale.last() : (score < scale.first() ? scale.first() : score)
  }  
}
```

The first static method creates a local RiskDSL object, to which we delegate evaluation of the closure; this trick simplifies DSL usage, because we only need one method call in which we define parameters and the evaluation closure.
Then it's all about closure calls. The nice hierchical assessment (<code>car { ... { }}</code>) is obtained thanks to groovy closure powerfulness.
The last method could be avoided, here we use it only to make result match scale.

## Conclusion

It takes only few minutes to design a basic DSL. Now you can focus on business needs.

## References

An [amazing presentation](http://fr.slideshare.net/glaforge/going-to-mars-with-groovy-domainspecific-languages) of DSL-writing in Groovy by Guillaume Laforge
